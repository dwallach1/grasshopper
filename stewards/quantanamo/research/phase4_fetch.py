#!/usr/bin/env python3
"""Download the free data for one phase-4 window. Confirmation is a separate command.

Development prices and filings stop at 2019-01-16 so a late-2018 exit can be
priced. They are not the confirmation set.
"""
from __future__ import annotations

import csv
import io
import json
import sys
import zipfile
from datetime import date, datetime, timezone
from pathlib import Path
from urllib.parse import quote

import pyarrow as pa
import pyarrow.parquet as pq

HERE = Path(__file__).resolve().parent
QNT = HERE.parent
sys.path.insert(0, str(QNT / "data"))

from http_cache import SEC_USER_AGENT, HttpError, fetch  # noqa: E402
from vendors import YAHOO_HEADERS, company_tickers, extra_submissions, submissions  # noqa: E402

from phase4_universe import Membership  # noqa: E402

CACHE = HERE / "cache"
STORE = CACHE / "phase4"
SEC = {"User-Agent": SEC_USER_AGENT, "Accept": "application/json"}
ETFS = ("SPY", "XLB", "XLC", "XLE", "XLF", "XLI", "XLK", "XLP", "XLRE", "XLU", "XLV", "XLY")
DEV_PRICE_START = date(2009, 1, 1)
DEV_PRICE_END = date(2019, 1, 16)
DEV_SIGNAL_START = date(2010, 1, 1)
DEV_SIGNAL_END = date(2018, 12, 31)


def _rows_from_columns(block: dict) -> list[dict]:
    if not isinstance(block, dict) or "form" not in block:
        return []
    n = len(block["form"])
    keys = ("form", "filingDate", "acceptanceDateTime", "accessionNumber", "items")
    out = []
    for i in range(n):
        row = {}
        for key in keys:
            values = block.get(key) or []
            row[key] = values[i] if i < len(values) else ""
        out.append(row)
    return out


def _write_jsonl(path: Path, rows: list[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w") as handle:
        for row in rows:
            handle.write(json.dumps(row) + "\n")


def _yahoo_bars(symbol: str, start: date, end: date) -> list[dict]:
    """Raw OHLC for fills, adjusted close for returns. A missing print is dropped."""
    period1 = int(datetime(start.year, start.month, start.day, tzinfo=timezone.utc).timestamp())
    period2 = int(datetime(end.year, end.month, end.day, tzinfo=timezone.utc).timestamp())
    url = (
        "https://query1.finance.yahoo.com/v8/finance/chart/"
        f"{quote(symbol)}?period1={period1}&period2={period2}&interval=1d&events=div%7Csplit"
        "&includeAdjustedClose=true"
    )
    body, _prov = fetch(url, root=CACHE, headers=YAHOO_HEADERS, min_interval=0.05, retries=5)
    payload = json.loads(body)
    result = ((payload.get("chart") or {}).get("result") or [None])[0]
    if not isinstance(result, dict):
        return []
    stamps = result.get("timestamp") or []
    quote_block = ((result.get("indicators") or {}).get("quote") or [{}])[0]
    adj = ((result.get("indicators") or {}).get("adjclose") or [{}])[0].get("adjclose") or []

    def at(seq, index):
        if not isinstance(seq, list) or index >= len(seq) or seq[index] is None:
            return None
        return seq[index]

    rows = []
    for i, stamp in enumerate(stamps):
        raw_close = at(quote_block.get("close"), i)
        adjusted = at(adj, i)
        open_ = at(quote_block.get("open"), i)
        high = at(quote_block.get("high"), i)
        low = at(quote_block.get("low"), i)
        if None in (raw_close, adjusted, open_, high, low):
            continue
        if min(raw_close, adjusted, open_, high, low) <= 0:
            continue
        rows.append({
            "symbol": symbol,
            "day": datetime.fromtimestamp(int(stamp), timezone.utc).date().isoformat(),
            "open": open_,
            "high": high,
            "low": low,
            "close": raw_close,
            "adj": adjusted,
            "volume": at(quote_block.get("volume"), i) or 0,
        })
    return rows


def fetch_prices(symbols: list[str], start: date, end: date) -> list[dict]:
    rows = []
    for i, symbol in enumerate(symbols, start=1):
        try:
            rows.extend(_yahoo_bars(symbol, start, end))
        except Exception as exc:
            print(json.dumps({"event": "price_miss", "symbol": symbol, "error": str(exc)[:160]}), flush=True)
        if i % 25 == 0:
            print(json.dumps({"event": "prices", "done": i, "of": len(symbols), "bars": len(rows)}), flush=True)
    return rows


def save_prices(rows: list[dict], path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    table = pa.table({key: [row[key] for row in rows] for key in ("symbol", "day", "open", "high", "low", "close", "adj", "volume")})
    pq.write_table(table, path)


def fetch_filings(symbols: list[str], tickers: dict[str, int]) -> tuple[list[dict], dict[str, str]]:
    filings = []
    sic = {}
    missing = []
    for i, symbol in enumerate(symbols, start=1):
        cik = tickers.get(symbol)
        if cik is None:
            missing.append(symbol)
            continue
        try:
            doc = submissions(CACHE, cik)
        except Exception as exc:
            print(json.dumps({"event": "submissions_miss", "symbol": symbol, "error": str(exc)[:160]}), flush=True)
            continue
        if doc.get("sic"):
            sic[symbol] = str(doc["sic"])
        blocks = [_rows_from_columns((doc.get("filings") or {}).get("recent") or {})]
        for extra in (doc.get("filings") or {}).get("files") or []:
            name = extra.get("name")
            if not name:
                continue
            try:
                blocks.append(_rows_from_columns(extra_submissions(CACHE, cik, name)))
            except Exception as exc:
                print(json.dumps({"event": "submissions_extra_miss", "symbol": symbol, "error": str(exc)[:120]}), flush=True)
        for block in blocks:
            for row in block:
                form = str(row["form"] or "")
                if form not in {"8-K", "8-K/A", "4", "4/A"}:
                    continue
                filings.append({
                    "symbol": symbol,
                    "cik": cik,
                    "form": form,
                    "filed": row["filingDate"],
                    "accepted": row["acceptanceDateTime"],
                    "accession": row["accessionNumber"],
                    "items": row["items"] or "",
                })
        if i % 25 == 0:
            print(json.dumps({"event": "filings", "done": i, "of": len(symbols), "rows": len(filings)}), flush=True)
    print(json.dumps({"event": "filings_done", "symbols": len(symbols), "unmatched": len(missing)}), flush=True)
    return filings, sic


def _frame(tag: str, unit: str, period: str) -> list[dict]:
    url = f"https://data.sec.gov/api/xbrl/frames/us-gaap/{tag}/{unit}/{period}.json"
    try:
        body, prov = fetch(url, root=CACHE, headers=SEC, min_interval=0.12)
    except HttpError as exc:
        if exc.status == 404:
            return []
        raise
    payload = json.loads(body)
    rows = []
    for item in payload.get("data") or []:
        if item.get("val") is None or item.get("end") is None or item.get("cik") is None:
            continue
        rows.append({
            "cik": int(item["cik"]),
            "end": item["end"],
            "val": item["val"],
            "tag": tag,
            "fetched_at": prov["fetched_at"],
        })
    return rows


def fetch_frames(start_year: int, end_year: int) -> list[dict]:
    rows = []
    for year in range(start_year, end_year + 1):
        for quarter in range(1, 5):
            rows.extend(_frame("GrossProfit", "USD", f"CY{year}Q{quarter}"))
            rows.extend(_frame("Assets", "USD", f"CY{year}Q{quarter}I"))
            rows.extend(_frame("EarningsPerShareDiluted", "USD-per-shares", f"CY{year}Q{quarter}"))
            print(json.dumps({"event": "frame", "year": year, "quarter": quarter, "rows": len(rows)}), flush=True)
    return rows


def fetch_insider_bytes(start_year: int, end_year: int, symbols: set[str]) -> list[dict]:
    import urllib.request
    dest = CACHE / "raw" / "insider"
    dest.mkdir(parents=True, exist_ok=True)
    out = []
    for year in range(start_year, end_year + 1):
        for quarter in range(1, 5):
            name = f"{year}q{quarter}_form345.zip"
            path = dest / name
            if not path.exists() or path.stat().st_size < 1000:
                url = "https://www.sec.gov/files/structureddata/data/insider-transactions-data-sets/" + name
                request = urllib.request.Request(url, headers={"User-Agent": SEC_USER_AGENT, "Accept": "*/*"})
                try:
                    with urllib.request.urlopen(request, timeout=120) as response:
                        path.write_bytes(response.read())
                except Exception as exc:
                    print(json.dumps({"event": "insider_miss", "file": name, "error": str(exc)[:160]}), flush=True)
                    continue
            try:
                out.extend(_parse_insider_zip(path, symbols))
            except zipfile.BadZipFile as exc:
                print(json.dumps({"event": "insider_bad_zip", "file": name, "error": str(exc)[:120]}), flush=True)
            print(json.dumps({"event": "insider", "file": name, "rows": len(out)}), flush=True)
    return out


def _parse_insider_zip(path: Path, symbols: set[str]) -> list[dict]:
    rows = []
    with zipfile.ZipFile(path) as archive:
        names = {name.upper(): name for name in archive.namelist()}
        def load(suffix: str) -> list[dict]:
            match = next(real for upper, real in names.items() if upper.endswith(suffix))
            text = archive.read(match).decode("utf-8", errors="replace")
            return list(csv.DictReader(io.StringIO(text), delimiter="\t"))
        submissions_rows = {row.get("ACCESSION_NUMBER"): row for row in load("SUBMISSION.TSV")}
        owners: dict[str, list[dict]] = {}
        for row in load("REPORTINGOWNER.TSV"):
            owners.setdefault(row.get("ACCESSION_NUMBER"), []).append(row)
        for row in load("NONDERIV_TRANS.TSV"):
            if (row.get("TRANS_CODE") or "").strip() != "P":
                continue
            if (row.get("TRANS_ACQUIRED_DISP_CD") or "").strip() != "A":
                continue
            submission = submissions_rows.get(row.get("ACCESSION_NUMBER")) or {}
            if (submission.get("DOCUMENT_TYPE") or "").strip() not in {"4", "4/A"}:
                continue
            symbol = (submission.get("ISSUERTRADINGSYMBOL") or "").upper().replace(".", "-").strip()
            if symbol not in symbols:
                continue
            try:
                shares = float(row.get("TRANS_SHARES") or 0)
                price = float(row.get("TRANS_PRICEPERSHARE") or 0)
            except ValueError:
                continue
            owner_rows = owners.get(row.get("ACCESSION_NUMBER")) or []
            rows.append({
                "accession": row.get("ACCESSION_NUMBER"),
                "symbol": symbol,
                "filed": submission.get("FILING_DATE"),
                "cik": submission.get("ISSUERCIK"),
                "plan": (submission.get("AFF10B5ONE") or "").strip(),
                "trans_date": row.get("TRANS_DATE"),
                "shares": shares,
                "price": price,
                "owners": [
                    {
                        "cik": owner.get("RPTOWNERCIK"),
                        "relationship": owner.get("RPTOWNER_RELATIONSHIP") or "",
                        "title": owner.get("RPTOWNER_TITLE") or owner.get("OFFICER_TITLE") or "",
                        "officer": owner.get("IS_OFFICER") or owner.get("RPTOWNER_IS_OFFICER") or "",
                        "director": owner.get("IS_DIRECTOR") or owner.get("RPTOWNER_IS_DIRECTOR") or "",
                    }
                    for owner in owner_rows
                ],
            })
    return rows


def fetch_dev() -> None:
    membership = Membership("sp500")
    symbols = membership.ever(DEV_SIGNAL_START, DEV_SIGNAL_END)
    symbols = [symbol for symbol in symbols if symbol not in {"SPY", *ETFS}]
    print(json.dumps({"event": "universe", "symbols": len(symbols)}), flush=True)
    tickers = company_tickers(CACHE)
    prices = fetch_prices([*ETFS, *symbols], DEV_PRICE_START, DEV_PRICE_END)
    save_prices(prices, STORE / "dev_prices.parquet")
    filings, sic = fetch_filings(symbols, tickers)
    _write_jsonl(STORE / "dev_filings.jsonl", filings)
    (STORE / "dev_sic.json").write_text(json.dumps(sic))
    frames = fetch_frames(2008, 2018)
    _write_jsonl(STORE / "dev_frames.jsonl", frames)
    insider = fetch_insider_bytes(2010, 2018, set(symbols))
    _write_jsonl(STORE / "dev_insider.jsonl", insider)
    print(json.dumps({
        "event": "dev_fetch_done",
        "prices": len(prices),
        "filings": len(filings),
        "sic": len(sic),
        "frames": len(frames),
        "insider": len(insider),
    }), flush=True)


def fetch_later() -> None:
    """Prices and filings for the 2019-06/2025 second check and the spent holdout."""
    membership = Membership("sp500")
    symbols = membership.ever(date(2019, 1, 1), date(2026, 12, 14))
    symbols = [symbol for symbol in symbols if symbol not in {"SPY", *ETFS}]
    print(json.dumps({"event": "universe", "symbols": len(symbols), "window": "later"}), flush=True)
    tickers = company_tickers(CACHE)
    prices = fetch_prices([*ETFS, *symbols], date(2018, 1, 1), date(2026, 12, 16))
    save_prices(prices, STORE / "later_prices.parquet")
    filings, sic = fetch_filings(symbols, tickers)
    _write_jsonl(STORE / "later_filings.jsonl", filings)
    (STORE / "later_sic.json").write_text(json.dumps(sic))
    frames = fetch_frames(2016, 2026)
    _write_jsonl(STORE / "later_frames.jsonl", frames)
    print(json.dumps({
        "event": "later_fetch_done",
        "prices": len(prices),
        "filings": len(filings),
        "frames": len(frames),
    }), flush=True)


def fetch_sp400() -> None:
    """Point-in-time S&P 400 bars and 8-Ks. No index ETF is a tradable name."""
    membership = Membership("sp400")
    symbols = membership.ever(date(2011, 11, 20), date(2026, 12, 14))
    symbols = [symbol for symbol in symbols if symbol not in {"SPY", *ETFS, "PLTR"}]
    print(json.dumps({"event": "universe", "symbols": len(symbols), "window": "sp400"}), flush=True)
    tickers = company_tickers(CACHE)
    prices = fetch_prices(symbols, date(2009, 1, 1), date(2026, 12, 16))
    save_prices(prices, STORE / "sp400_prices.parquet")
    filings, sic = fetch_filings(symbols, tickers)
    _write_jsonl(STORE / "sp400_filings.jsonl", filings)
    (STORE / "sp400_sic.json").write_text(json.dumps({"n": len(sic)}))
    print(json.dumps({"event": "sp400_fetch_done", "prices": len(prices), "filings": len(filings)}), flush=True)


def main(argv=None) -> int:
    command = (argv or sys.argv[1:])[:1]
    if command == ["dev"]:
        fetch_dev()
        return 0
    if command == ["later"]:
        fetch_later()
        return 0
    if command == ["sp400"]:
        fetch_sp400()
        return 0
    print(json.dumps({"error": "use dev, later, or sp400"}))
    return 1


if __name__ == "__main__":
    sys.exit(main())
