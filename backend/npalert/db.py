"""SQLite storage. Every query uses bound parameters and every row carries an org_id."""
from __future__ import annotations

import os
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator, Optional

DATA_DIR = Path(os.getenv("NPALERT_DATA_DIR", Path(__file__).resolve().parent.parent / "data"))
LIVE_DB = DATA_DIR / "npalert.db"
SEED_DB = DATA_DIR / "seed.db"  # pristine copy; "Reset demo data" restores from it

SCHEMA = """
CREATE TABLE organizations (id INTEGER PRIMARY KEY, name TEXT NOT NULL, city TEXT NOT NULL, settings TEXT NOT NULL);
CREATE TABLE branches (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL REFERENCES organizations(id), name TEXT NOT NULL,
  UNIQUE (org_id, name));
CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE, name TEXT NOT NULL, role TEXT NOT NULL,
  branch_id INTEGER REFERENCES branches(id), password_hash TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE memberships (user_id INTEGER NOT NULL REFERENCES users(id), org_id INTEGER NOT NULL REFERENCES organizations(id),
  PRIMARY KEY (user_id, org_id));
CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
  org_id INTEGER NOT NULL, expires_at TEXT NOT NULL);
CREATE TABLE borrowers (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, name TEXT NOT NULL, occupation TEXT NOT NULL,
  phone_last4 TEXT NOT NULL);
CREATE TABLE loans (
  org_id INTEGER NOT NULL, id TEXT NOT NULL, borrower_id INTEGER NOT NULL REFERENCES borrowers(id),
  branch_id INTEGER NOT NULL REFERENCES branches(id), officer_id INTEGER REFERENCES users(id),
  product TEXT NOT NULL, principal REAL NOT NULL, outstanding REAL NOT NULL, emi REAL NOT NULL,
  tenure INTEGER NOT NULL, months_on_book INTEGER NOT NULL, due_day INTEGER NOT NULL,
  pay_m6 REAL, pay_m5 REAL, pay_m4 REAL, pay_m3 REAL, pay_m2 REAL, pay_m1 REAL, dpd INTEGER NOT NULL,
  new_loan_days_ago REAL, other_loans REAL, other_emi REAL, monthly_income REAL, income_change_pct REAL,
  txn_change_pct REAL, calls_attempted REAL, calls_answered REAL, prior_loans REAL,
  action TEXT NOT NULL, source TEXT NOT NULL, updated_at TEXT NOT NULL,
  PRIMARY KEY (org_id, id));
CREATE TABLE repayments (org_id INTEGER NOT NULL, loan_id TEXT NOT NULL, month TEXT NOT NULL, timing REAL, dpd INTEGER,
  outstanding REAL, income REAL, txn REAL, answer REAL, PRIMARY KEY (org_id, loan_id, month));
CREATE TABLE predictions (org_id INTEGER NOT NULL, loan_id TEXT NOT NULL, month TEXT NOT NULL, p REAL, lo REAL, hi REAL,
  points TEXT NOT NULL, model_version TEXT NOT NULL, engine TEXT NOT NULL, scored_at TEXT NOT NULL,
  PRIMARY KEY (org_id, loan_id, month));
CREATE TABLE model_versions (version TEXT PRIMARY KEY, created_at TEXT NOT NULL, status TEXT NOT NULL, note TEXT NOT NULL);
CREATE TABLE signals (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, loan_id TEXT NOT NULL, family TEXT NOT NULL,
  rule TEXT NOT NULL, evidence TEXT NOT NULL, detected_on TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'new',
  acted_by INTEGER, acted_at TEXT, UNIQUE (org_id, loan_id, rule));
CREATE TABLE cases (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, loan_id TEXT NOT NULL, stage TEXT NOT NULL,
  priority TEXT NOT NULL, owner_id INTEGER NOT NULL, officer_id INTEGER, reasons TEXT NOT NULL, due_on TEXT NOT NULL,
  risk_at_open REAL, outstanding_at_open REAL, created_at TEXT NOT NULL, closed_at TEXT, outcome TEXT);
CREATE TABLE interventions (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, case_id INTEGER NOT NULL REFERENCES cases(id),
  recommended TEXT NOT NULL, action TEXT NOT NULL, language TEXT NOT NULL, message TEXT NOT NULL, edited INTEGER NOT NULL,
  status TEXT NOT NULL, model_version TEXT NOT NULL, proposed_by INTEGER NOT NULL, proposed_at TEXT NOT NULL,
  decided_by INTEGER, decided_at TEXT, decision_note TEXT);
CREATE TABLE follow_ups (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, case_id INTEGER NOT NULL REFERENCES cases(id),
  due_on TEXT NOT NULL, note TEXT NOT NULL, done_at TEXT, result TEXT);
CREATE TABLE notes (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, loan_id TEXT NOT NULL, case_id INTEGER, author_id INTEGER NOT NULL,
  kind TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE audit (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, at TEXT NOT NULL, user_id INTEGER, actor TEXT NOT NULL,
  action TEXT NOT NULL, entity TEXT NOT NULL, entity_id TEXT, detail TEXT NOT NULL, model_version TEXT);
CREATE TABLE imports (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, filename TEXT NOT NULL, content TEXT, status TEXT NOT NULL,
  rows_total INTEGER NOT NULL, rows_ok INTEGER NOT NULL DEFAULT 0, rows_bad INTEGER NOT NULL DEFAULT 0, added INTEGER NOT NULL DEFAULT 0,
  updated INTEGER NOT NULL DEFAULT 0, flagged INTEGER NOT NULL DEFAULT 0, report TEXT, user_id INTEGER NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX idx_pred ON predictions (org_id, month);
CREATE INDEX idx_sig ON signals (org_id, loan_id);
CREATE INDEX idx_audit ON audit (org_id, at);
"""


def connect(path: Optional[Path] = None) -> sqlite3.Connection:
    con = sqlite3.connect(str(path or LIVE_DB), timeout=10, check_same_thread=False)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys = ON")
    return con


@contextmanager
def transaction(con: sqlite3.Connection) -> Iterator[sqlite3.Connection]:
    """Commit everything in the block, or nothing."""
    try:
        yield con
        con.commit()
    except BaseException:
        con.rollback()
        raise


def restore_seed(target: Optional[Path] = None) -> None:
    """Copy the pristine seed over a database, in place and safely."""
    if not SEED_DB.exists():
        from .seed import build_seed

        build_seed(SEED_DB)
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    src, dst = sqlite3.connect(str(SEED_DB)), sqlite3.connect(str(target or LIVE_DB), timeout=10)
    try:
        src.backup(dst)
    finally:
        src.close()
        dst.close()
