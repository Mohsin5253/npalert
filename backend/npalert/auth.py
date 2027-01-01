"""Local sign-in and role permissions. No external identity provider is used."""
from __future__ import annotations

import hashlib
import hmac
import os
import secrets
from datetime import datetime, timedelta, timezone
from typing import Dict, FrozenSet, Optional

ROLES: Dict[str, dict] = {
    "admin": {"label": "Organization Administrator", "home": "/app/admin",
              "can": {"view", "import", "export", "audit", "model.pause", "admin", "settings", "reset", "case.assign"}},
    "cro": {"label": "Chief Risk Officer", "home": "/app/command",
            "can": {"view", "alert.act", "case.create", "case.assign", "case.update", "propose", "approve", "import", "export", "audit", "model.pause", "settings", "reset"}},
    "analyst": {"label": "Credit Risk Analyst", "home": "/app/early-warning",
                "can": {"view", "alert.act", "case.create", "propose", "import", "export"}},
    "manager": {"label": "Collection Manager", "home": "/app/queue",
                "can": {"view", "alert.act", "case.create", "case.assign", "case.update", "propose", "approve", "export"}},
    "officer": {"label": "Field Officer", "home": "/app/queue",
                "can": {"view", "alert.act", "case.create", "case.update", "propose"}},
    "auditor": {"label": "Compliance Auditor", "home": "/app/audit", "can": {"view", "audit", "export"}},
}
PERMISSIONS = {
    "view": "View portfolio and borrowers", "alert.act": "Acknowledge alerts", "case.create": "Open cases",
    "case.assign": "Assign and reassign cases", "case.update": "Update cases and record outcomes",
    "propose": "Propose interventions", "approve": "Approve interventions", "import": "Import loan files",
    "export": "Export data and reports", "audit": "View audit logs", "model.pause": "Pause and resume scoring",
    "settings": "Change risk settings", "admin": "Manage users and branches", "reset": "Reset demo data",
}
SESSION_HOURS = int(os.getenv("NPALERT_SESSION_HOURS", "12"))


def can(role: str) -> FrozenSet[str]:
    return frozenset(ROLES[role]["can"])


def hash_password(password: str, salt: Optional[bytes] = None) -> str:
    salt = salt or secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=2 ** 14, r=8, p=1)
    return f"{salt.hex()}${digest.hex()}"


def check_password(password: str, stored: str) -> bool:
    salt, _ = stored.split("$", 1)
    return hmac.compare_digest(hash_password(password, bytes.fromhex(salt)), stored)


def now() -> datetime:
    return datetime.now(timezone.utc)


def iso(t: Optional[datetime] = None) -> str:
    return (t or now()).isoformat(timespec="seconds")


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def open_session(con, user_id: int, org_id: int) -> str:
    """Create a session. Only the hash is stored, so a leaked database holds no usable tokens."""
    token = secrets.token_urlsafe(32)
    con.execute("DELETE FROM sessions WHERE expires_at < ?", (iso(),))
    con.execute("INSERT INTO sessions VALUES (?,?,?,?)", (token_hash(token), user_id, org_id, iso(now() + timedelta(hours=SESSION_HOURS))))
    return token
