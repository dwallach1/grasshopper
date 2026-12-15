"""Filing events for E7.0. A price before the acceptance timestamp is never used."""
from __future__ import annotations

import csv
import io
import json
import zipfile
from collections import defaultdict
from datetime import date, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

ET = ZoneInfo("America/New_York")
EXCLUDED = frozenset({
    "PLTR", "SPY", "QQQ", "XLB", "XLC", "XLE", "XLF", "XLI", "XLK", "XLP", "XLRE", "XLU", "XLV", "XLY",
})


def parse_day(value: str) -> date | None:
    text = str(value or "").strip()
    if not text:
        return None
    for fmt, width in (("%Y-%m-%d", 10), ("%d-%b-%Y", 11)):
        try:
            return datetime.strptime(text[:width], fmt).date()
        except ValueError:
            continue
    return None


def acceptance_stamp(value: str) -> datetime | None:
    if not value:
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(ET)
    except ValueError:
        return None


def entry_choice(stamp: datetime, sessions: list[date], index: dict[date, int]) -> tuple[str, date] | None:
    """Return ('open' or 'close', session). None when the clock is missing or no session follows."""
    day = stamp.date()
    minutes = stamp.hour * 60 + stamp.minute
    if day in index and minutes < 9 * 60 + 30:
        return "open", day
    if day in index and minutes < 16 * 60:
        return "close", day
    for session in sessions:
        if session > day:
            return "open", session
    return None


def _role(owner: dict) -> tuple[bool, bool]:
    relationship = (owner.get("relationship") or "").upper()
    title = (owner.get("title") or "").upper()
    officer = relationship.find("OFFICER") >= 0 or str(owner.get("officer") or "").strip() in {"1", "true", "Y"}
    director = relationship.find("DIRECTOR") >= 0 or str(owner.get("director") or "").strip() in {"1", "true", "Y"}
    text = relationship + " " + title
    chief = "CHIEF EXECUTIVE" in text or "CHIEF FINANCIAL" in text or " CEO" in f" {text}" or text.startswith("CEO") or " CFO" in f" {text}" or text.startswith("CFO")
    return officer or director, chief


def load_acceptances(paths: list[Path]) -> dict[str, str]:
    found = {}
    for path in paths:
        if not path.exists():
            continue
        with path.open() as handle:
            for line in handle:
                if '"accepted"' not in line:
                    continue
                row = json.loads(line)
                form = str(row.get("form") or "")
                if not form.startswith("4") and form != "SC 13D":
                    continue
                accession = row.get("accession")
                accepted = row.get("accepted")
                if accession and accepted:
                    found[accession] = accepted
    return found


def parse_purchases(zip_paths: list[Path], symbols: set[str]) -> list[dict]:
    rows = []
    for path in zip_paths:
        with zipfile.ZipFile(path) as archive:
            names = {name.upper(): name for name in archive.namelist()}
            def load(suffix: str) -> list[dict]:
                match = next(real for upper, real in names.items() if upper.endswith(suffix))
                text = archive.read(match).decode("utf-8", errors="replace")
                return list(csv.DictReader(io.StringIO(text), delimiter="\t"))
            submissions = {}
            for row in load("SUBMISSION.TSV"):
                if (row.get("DOCUMENT_TYPE") or "").strip() != "4":
                    continue
                symbol = (row.get("ISSUERTRADINGSYMBOL") or "").upper().replace(".", "-").strip()
                if symbol in symbols:
                    submissions[row.get("ACCESSION_NUMBER")] = row
            owners = defaultdict(list)
            for row in load("REPORTINGOWNER.TSV"):
                if row.get("ACCESSION_NUMBER") in submissions:
                    owners[row.get("ACCESSION_NUMBER")].append(row)
            for row in load("NONDERIV_TRANS.TSV"):
                accession = row.get("ACCESSION_NUMBER")
                submission = submissions.get(accession)
                if submission is None or (row.get("TRANS_CODE") or "").strip() != "P":
                    continue
                if (row.get("TRANS_ACQUIRED_DISP_CD") or "").strip() != "A":
                    continue
                try:
                    shares = float(row.get("TRANS_SHARES") or 0)
                    price = float(row.get("TRANS_PRICEPERSHARE") or 0)
                    following = float(row.get("SHRS_OWND_FOLWNG_TRANS") or 0)
                except ValueError:
                    continue
                if shares <= 0 or price <= 0:
                    continue
                symbol = (submission.get("ISSUERTRADINGSYMBOL") or "").upper().replace(".", "-").strip()
                parsed_owners = []
                for owner in owners.get(accession, []):
                    eligible, chief = _role({
                        "relationship": owner.get("RPTOWNER_RELATIONSHIP") or "",
                        "title": owner.get("RPTOWNER_TITLE") or owner.get("OFFICER_TITLE") or "",
                        "officer": owner.get("IS_OFFICER") or "",
                        "director": owner.get("IS_DIRECTOR") or "",
                    })
                    if not eligible or not owner.get("RPTOWNERCIK"):
                        continue
                    parsed_owners.append({"cik": owner.get("RPTOWNERCIK"), "chief": chief})
                if not parsed_owners:
                    continue
                rows.append({
                    "accession": accession,
                    "symbol": symbol,
                    "trans": parse_day(row.get("TRANS_DATE") or ""),
                    "value": shares * price,
                    "shares": shares,
                    "following": following,
                    "plan": (submission.get("AFF10B5ONE") or "").strip(),
                    "owners": parsed_owners,
                })
    return rows


def clusters(purchases: list[dict], sessions: list[date], index: dict[date, int], accepted: dict[str, str]) -> tuple[list[dict], list[dict]]:
    """E1 clusters and E2 chief buys. Purchases without an acceptance time are ignored."""
    usable = []
    for row in purchases:
        if row["symbol"] in EXCLUDED or str(row.get("plan") or "") in {"1", "true", "Y"}:
            continue
        stamp = acceptance_stamp(accepted.get(row["accession"]) or "")
        choice = None if stamp is None else entry_choice(stamp, sessions, index)
        if choice is None or row["trans"] is None:
            continue
        usable.append({**row, "stamp": stamp, "fill": choice[0], "entry_day": choice[1]})
    e1 = []
    e2 = []
    by_symbol = defaultdict(list)
    for row in usable:
        by_symbol[row["symbol"]].append(row)
    for symbol, rows in by_symbol.items():
        rows.sort(key=lambda item: item["stamp"])
        seen = set()
        for row in rows:
            i = index.get(row["entry_day"])
            if i is None:
                continue
            window = [
                other for other in rows
                if other["stamp"] <= row["stamp"] and index.get(other["entry_day"]) is not None
                and i - index[other["entry_day"]] <= 10
            ]
            owners = {owner["cik"] for other in window for owner in other["owners"]}
            total = sum(other["value"] for other in window)
            key = (symbol, row["entry_day"])
            if len(owners) >= 2 and total >= 100_000 and key not in seen:
                seen.add(key)
                e1.append({"symbol": symbol, "entry_day": row["entry_day"], "fill": row["fill"], "strength": total})
            for owner in row["owners"]:
                shares = row.get("shares") or 0
                following = row.get("following") or 0
                before = following - shares
                increase = shares / before if before > 0 else None
                if owner["chief"] and (row["value"] >= 250_000 or (increase is not None and increase >= 0.10)):
                    e2.append({
                        "symbol": symbol, "entry_day": row["entry_day"], "fill": row["fill"],
                        "strength": row["value"], "accession": row["accession"],
                    })
                    break
    return e1, e2


def form_13d(filings: list[dict], sessions: list[date], index: dict[date, int]) -> list[dict]:
    found = []
    seen = set()
    for row in filings:
        if row.get("form") != "SC 13D" or row.get("symbol") in EXCLUDED:
            continue
        stamp = acceptance_stamp(row.get("accepted") or "")
        choice = None if stamp is None else entry_choice(stamp, sessions, index)
        if choice is None:
            continue
        key = (row["symbol"], choice[1], row.get("accession"))
        if key in seen:
            continue
        seen.add(key)
        found.append({"symbol": row["symbol"], "entry_day": choice[1], "fill": choice[0], "strength": 1.0})
    return found
