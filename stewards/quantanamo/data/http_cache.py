"""Disk cache for vendor HTTP. Every saved body records the URL and the fetch time."""
from __future__ import annotations

import gzip
import hashlib
import json
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

SEC_USER_AGENT = "Grasshopper QUANTANAMO research (quantanamo-research@example.com)"
DEFAULT_USER_AGENT = "grasshopper-quantanamo/data"


class HttpError(RuntimeError):
    def __init__(self, status: int, url: str, detail: str = ""):
        super().__init__(f"HTTP {status} {url} {detail[:180]}")
        self.status = status
        self.url = url


def cache_path(root: Path, url: str) -> Path:
    digest = hashlib.sha256(url.encode()).hexdigest()
    return root / "raw" / "http" / digest[:2] / f"{digest}.json.gz"


def fetch(url: str, *, root: Path, headers: dict | None = None, timeout: int = 60,
          min_interval: float = 0.0, retries: int = 4) -> tuple[bytes, dict]:
    """Return (body, provenance). A cached body is not fetched again."""
    path = cache_path(root, url)
    if path.exists():
        saved = json.loads(gzip.decompress(path.read_bytes()).decode())
        return saved["body"].encode("utf-8"), {
            "source_url": url,
            "fetched_at": saved["fetched_at"],
            "cache": "hit",
        }
    path.parent.mkdir(parents=True, exist_ok=True)
    last = None
    for attempt in range(retries):
        if min_interval:
            time.sleep(min_interval)
        request = urllib.request.Request(url, headers=headers or {"User-Agent": DEFAULT_USER_AGENT})
        try:
            with urllib.request.urlopen(request, timeout=timeout) as response:
                body = response.read()
            break
        except urllib.error.HTTPError as exc:
            last = HttpError(exc.code, url)
            if exc.code not in (429, 500, 502, 503, 504) or attempt + 1 == retries:
                raise last from None
            time.sleep(1.5 * (attempt + 1))
        except Exception as exc:
            last = exc
            if attempt + 1 == retries:
                raise
            time.sleep(1.5 * (attempt + 1))
    else:
        raise RuntimeError(str(last))
    fetched_at = datetime.now(timezone.utc).isoformat()
    payload = {"url": url, "fetched_at": fetched_at, "body": body.decode("utf-8", errors="replace")}
    path.write_bytes(gzip.compress(json.dumps(payload).encode()))
    return body, {"source_url": url, "fetched_at": fetched_at, "cache": "miss"}
