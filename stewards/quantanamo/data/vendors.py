"""SEC EDGAR, Yahoo daily charts, and public index lists. No API key. No made-up prices."""
from __future__ import annotations

import csv
import io
import json
import time
from datetime import date, datetime, timezone
from pathlib import Path
from urllib.parse import quote

from http_cache import SEC_USER_AGENT, fetch

SEC_HEADERS = {"User-Agent": SEC_USER_AGENT, "Accept": "application/json"}
YAHOO_HEADERS = {"User-Agent": "grasshopper-quantanamo/yahoo", "Accept": "application/json"}


def company_tickers(root: Path) -> dict[str, int]:
    """Ticker to CIK from the SEC's public company list."""
    body, _prov = fetch(
        "https://www.sec.gov/files/company_tickers.json",
        root=root, headers=SEC_HEADERS, min_interval=0.15,
    )
    payload = json.loads(body)
    out = {}
    for row in payload.values():
        ticker = str(row.get("ticker") or "").upper().replace(".", "-")
        if ticker:
            out[ticker] = int(row["cik_str"])
    return out


def sp500(root: Path) -> list[dict]:
    body, prov = fetch(
        "https://raw.githubusercontent.com/datasets/s-and-p-500-companies/main/data/constituents.csv",
        root=root, headers={"User-Agent": "grasshopper-quantanamo/universe"}, min_interval=0.1,
    )
    rows = []
    for row in csv.DictReader(io.StringIO(body.decode())):
        symbol = str(row.get("Symbol") or "").upper().replace(".", "-")
        if not symbol or symbol == "PLTR":
            continue
        rows.append({
            "symbol": symbol,
            "name": row.get("Security") or "",
            "sector": row.get("GICS Sector") or None,
            "industry": row.get("GICS Sub-Industry") or None,
            "index": "sp500",
            "source": "github:datasets/s-and-p-500-companies",
            "fetched_at": prov["fetched_at"],
        })
    return rows


def submissions(root: Path, cik: int) -> dict:
    url = f"https://data.sec.gov/submissions/CIK{cik:010d}.json"
    body, prov = fetch(url, root=root, headers=SEC_HEADERS, min_interval=0.12)
    return json.loads(body) | {"_provenance": prov}


def extra_submissions(root: Path, cik: int, name: str) -> dict:
    url = f"https://data.sec.gov/submissions/{name}"
    body, prov = fetch(url, root=root, headers=SEC_HEADERS, min_interval=0.12)
    return json.loads(body) | {"_provenance": prov}


def earnings_frames(root: Path, year: int, quarter: int) -> list[dict]:
    """Quarterly diluted EPS for every filer in that calendar frame. 404 is an empty list."""
    url = (
        "https://data.sec.gov/api/xbrl/frames/us-gaap/"
        f"EarningsPerShareDiluted/USD-per-shares/CY{year}Q{quarter}.json"
    )
    try:
        body, prov = fetch(url, root=root, headers=SEC_HEADERS, min_interval=0.12)
    except Exception as exc:
        if "HTTP 404" in str(exc):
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
            "start": item.get("start"),
            "val": item["val"],
            "frame": f"CY{year}Q{quarter}",
            "accn": item.get("accn"),
            "source": "sec_edgar_xbrl_frame",
            "source_url": url,
            "fetched_at": prov["fetched_at"],
        })
    return rows


def sic_for(root: Path, cik: int) -> dict | None:
    """SIC description from submissions. Missing stays missing."""
    doc = submissions(root, cik)
    sic = str(doc.get("sicDescription") or "").strip()
    if not sic:
        return None
    return {
        "sector": sic,
        "industry": str(doc.get("sic") or "").strip() or None,
        "source": "sec_edgar_sic",
        "fetched_at": doc.get("_provenance", {}).get("fetched_at"),
    }


def yahoo_daily(root: Path, symbol: str, start: date, end: date) -> list[dict]:
    """Regular daily bars. A null open/high/low/close is dropped, not filled in."""
    period1 = int(datetime(start.year, start.month, start.day, tzinfo=timezone.utc).timestamp())
    period2 = int(datetime(end.year, end.month, end.day, tzinfo=timezone.utc).timestamp())
    url = (
        "https://query1.finance.yahoo.com/v8/finance/chart/"
        f"{quote(symbol)}?period1={period1}&period2={period2}&interval=1d&events=div%7Csplit"
        "&includeAdjustedClose=true"
    )
    body, prov = fetch(url, root=root, headers=YAHOO_HEADERS, min_interval=0.05, retries=5)
    payload = json.loads(body)
    result = ((payload.get("chart") or {}).get("result") or [None])[0]
    if not isinstance(result, dict):
        return []
    stamps = result.get("timestamp") or []
    quote_block = ((result.get("indicators") or {}).get("quote") or [{}])[0]
    adj = ((result.get("indicators") or {}).get("adjclose") or [{}])[0].get("adjclose") or []
    rows = []
    for i, stamp in enumerate(stamps):
        def at(seq):
            if not isinstance(seq, list) or i >= len(seq):
                return None
            value = seq[i]
            if value is None:
                return None
            return value

        close = at(adj) if i < len(adj) and adj[i] is not None else at(quote_block.get("close"))
        open_ = at(quote_block.get("open"))
        high = at(quote_block.get("high"))
        low = at(quote_block.get("low"))
        volume = at(quote_block.get("volume"))
        if close is None or open_ is None or high is None or low is None:
            continue
        if min(close, open_, high, low) <= 0:
            continue
        day = datetime.fromtimestamp(int(stamp), timezone.utc).date().isoformat()
        rows.append({
            "symbol": symbol,
            "day": day,
            "open": open_,
            "high": high,
            "low": low,
            "close": close,
            "volume": volume,
            "adjusted": i < len(adj) and adj[i] is not None,
            "source": "yahoo_chart_1d",
            "source_url": url.split("?")[0],
            "fetched_at": prov["fetched_at"],
        })
    return rows


def polite_sleep(seconds: float) -> None:
    time.sleep(seconds)
