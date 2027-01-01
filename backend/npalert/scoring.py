"""Score raw loan records and save them. Shared by the seed script and CSV import."""
from __future__ import annotations

import hashlib
import json
from datetime import date, timedelta
from typing import Dict, List, Optional

import numpy as np
import pandas as pd

from .engine import get_engine
from .features import OFFSETS, build_features
from .signals import RULES, fired, recommend

MONTHS = [f"2026-{m:02d}" for m in range(1, 13)]
AS_OF = date(2026, 12, 31)
RAW = OFFSETS + ["dpd", "new_loan_days_ago", "other_loans", "other_emi", "monthly_income", "income_change_pct",
                 "txn_change_pct", "calls_attempted", "calls_answered", "prior_loans"]
LOAN_COLUMNS = ["org_id", "id", "borrower_id", "branch_id", "officer_id", "product", "principal", "outstanding", "emi",
                "tenure", "months_on_book", "due_day", *RAW, "action", "source", "updated_at"]


def none(v):
    """SQLite-friendly value: NaN becomes NULL and NumPy types become Python types."""
    if v is None or (isinstance(v, (float, np.floating)) and np.isnan(v)):
        return None
    return v.item() if isinstance(v, np.generic) else v


def score_records(df: pd.DataFrame) -> dict:
    """Features, probabilities, contributions, fired rules and suggested action per row."""
    engine = get_engine()
    features = build_features(df)
    scored = engine.score(features)
    npa = (df["dpd"].to_numpy(dtype=float) > 90)
    rows: List[dict] = []
    for i, f in enumerate(features.to_dict("records")):
        p = None if npa[i] else float(scored["p"][i])
        rows.append({
            "features": f, "p": p,
            "lo": None if npa[i] else float(scored["lo"][i]), "hi": None if npa[i] else float(scored["hi"][i]),
            "points": [round(float(v), 3) for v in scored["points"][i]],
            "fired": fired(f), "action": recommend(f, p), "new_loan_days": none(df["new_loan_days_ago"].iloc[i]),
        })
    return {"rows": rows, "base": scored["base"], "engine": engine.name, "version": engine.version}


def month_end(month: str) -> date:
    y, m = map(int, month.split("-"))
    return (date(y + m // 12, m % 12 + 1, 1)) - timedelta(days=1)


def detection_date(loan_id: str, rule: str, month: str) -> str:
    """A stable day inside the month in which a rule first fired."""
    h = int(hashlib.sha256(f"{loan_id}|{rule}".encode()).hexdigest(), 16)
    return (month_end(month) - timedelta(days=h % 24)).isoformat()


def save_prediction(con, org: int, loan_id: str, month: str, row: dict, meta: dict, at: str) -> None:
    con.execute("INSERT OR REPLACE INTO predictions VALUES (?,?,?,?,?,?,?,?,?,?)",
                (org, loan_id, month, row["p"], row["lo"], row["hi"], json.dumps(row["points"]), meta["version"], meta["engine"], at))


def save_signals(con, org: int, loan_id: str, row: dict, first_month: Optional[Dict[str, str]] = None) -> None:
    """Insert new signals, refresh the evidence on existing ones, drop ones that no longer apply."""
    for rule in row["fired"]:
        family, _, evidence = RULES[rule]
        month = (first_month or {}).get(rule, MONTHS[-1])
        detected = detection_date(loan_id, rule, month)
        if rule == "New loan taken" and row["new_loan_days"] is not None:
            detected = (AS_OF - timedelta(days=int(row["new_loan_days"]))).isoformat()
        con.execute(
            "INSERT INTO signals (org_id, loan_id, family, rule, evidence, detected_on) VALUES (?,?,?,?,?,?) "
            "ON CONFLICT (org_id, loan_id, rule) DO UPDATE SET evidence = excluded.evidence",
            (org, loan_id, family, rule, evidence(row["features"]), detected))
    marks = ",".join("?" * len(row["fired"])) or "''"
    con.execute(f"DELETE FROM signals WHERE org_id=? AND loan_id=? AND status='new' AND rule NOT IN ({marks})", (org, loan_id, *row["fired"]))


def upsert_loan(con, values: dict) -> None:
    cols = ",".join(LOAN_COLUMNS)
    marks = ",".join("?" * len(LOAN_COLUMNS))
    updates = ",".join(f"{c}=excluded.{c}" for c in LOAN_COLUMNS if c not in ("org_id", "id"))
    con.execute(f"INSERT INTO loans ({cols}) VALUES ({marks}) ON CONFLICT (org_id, id) DO UPDATE SET {updates}",
                [none(values[c]) for c in LOAN_COLUMNS])


def features_of(loan: dict) -> dict:
    """Recompute the model inputs for one stored loan."""
    df = pd.DataFrame([{c: loan[c] for c in RAW + ["emi"]}]).astype(float)
    return {k: float(v) for k, v in build_features(df).iloc[0].items()}


