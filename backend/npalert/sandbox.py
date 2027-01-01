"""One private copy of the demo database per visitor, for public hosting.

On a laptop everybody at the table should see the same data, so this is off.
On a public link it must be on: otherwise one stranger could read another's
uploaded file, or reset the data in the middle of their demo.
"""
from __future__ import annotations

import os
import re
import secrets
import time
from pathlib import Path
from typing import Optional

from .db import DATA_DIR, LIVE_DB, restore_seed

ENABLED = os.getenv("NPALERT_SANDBOX", "0") == "1"
COOKIE = "npalert_box"
BOXES = DATA_DIR / "boxes"
MAX_BOXES = int(os.getenv("NPALERT_SANDBOX_MAX", "60"))  # about 4 MB each
IDLE_SECONDS = 2 * 3600
_TOKEN = re.compile(r"[A-Za-z0-9_-]{32,64}")


def find(token: Optional[str]) -> Optional[Path]:
    """The visitor's database, or None. The pattern check keeps cookies from naming other files."""
    if not ENABLED or not token or not _TOKEN.fullmatch(token):
        return None
    path = BOXES / f"{token}.db"
    if not path.is_file():
        return None
    try:
        os.utime(path)  # marks it as in use
    except OSError:
        return None
    return path


def database_for(token: Optional[str]) -> Path:
    """Visitors without a copy read the shared one, which never holds a session or an upload."""
    return find(token) or LIVE_DB


def create() -> str:
    BOXES.mkdir(parents=True, exist_ok=True)
    boxes = sorted(BOXES.glob("*.db"), key=lambda p: p.stat().st_mtime)
    stale = [p for p in boxes if p.stat().st_mtime < time.time() - IDLE_SECONDS]
    fresh = [p for p in boxes if p not in stale]
    for path in stale + fresh[: max(0, len(fresh) - MAX_BOXES + 1)]:
        path.unlink(missing_ok=True)
    token = secrets.token_urlsafe(32)
    restore_seed(BOXES / f"{token}.db")
    return token
