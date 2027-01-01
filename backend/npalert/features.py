"""Turns raw loan records into the 13 numbers the model reads.

The same function serves training, seeding and CSV import, so a loan gets the
same features whichever way it arrives.
"""
from __future__ import annotations

from typing import Dict

import numpy as np
import pandas as pd

OFFSETS = ["pay_m6", "pay_m5", "pay_m4", "pay_m3", "pay_m2", "pay_m1"]  # oldest to newest

# name -> (label, family, monotone direction: +1 means "higher value, higher risk")
FEATURES: Dict[str, tuple] = {
    "pay_recent": ("Recent payment timing", "repayment", 1),
    "pay_trend": ("Drift towards the due date", "repayment", 1),
    "last_day_streak": ("EMIs paid on the last day or later", "repayment", 1),
    "pay_irregularity": ("Irregular payment dates", "repayment", 0),
    "unpaid_6m": ("EMIs not paid in their month", "repayment", 1),
    "dpd": ("Days past due", "repayment", 1),
    "new_loan_60d": ("New loan in the last 60 days", "borrower", 1),
    "other_loans": ("Other active loans", "borrower", 1),
    "obligation_ratio": ("Share of income going to EMIs", "borrower", 1),
    "prior_loans": ("Earlier loans repaid", "borrower", -1),
    "income_change": ("Change in business income", "transaction", -1),
    "txn_change": ("Change in transaction activity", "transaction", -1),
    "answer_rate": ("Calls answered", "behaviour", -1),
}
FEATURE_NAMES = list(FEATURES)

# Never used for scoring, and shown as such on the Model Intelligence page.
EXCLUDED = ["Name", "Gender", "Age", "Religion or caste", "Marital status", "Address or branch", "Occupation"]


def build_features(df: pd.DataFrame) -> pd.DataFrame:
    """Compute model features. Missing inputs stay missing; the model handles them."""
    pay = df[OFFSETS].to_numpy(dtype=float)
    f = pd.DataFrame(index=df.index)
    with np.errstate(all="ignore"):
        f["pay_recent"] = np.nanmean(pay[:, 3:], axis=1)
        f["pay_trend"] = np.nanmean(pay[:, 3:], axis=1) - np.nanmean(pay[:, :3], axis=1)
        f["pay_irregularity"] = np.nanstd(np.minimum(pay, 15), axis=1)
    # Count back from the newest EMI until one was paid early.
    on_last_day = pay[:, ::-1] >= 0
    f["last_day_streak"] = np.cumprod(on_last_day, axis=1).sum(axis=1).astype(float)
    f["unpaid_6m"] = (pay >= 30).sum(axis=1).astype(float)
    f["dpd"] = df["dpd"].astype(float)
    days = df["new_loan_days_ago"].astype(float)
    f["new_loan_60d"] = ((days >= 0) & (days <= 60)).astype(float)
    f["other_loans"] = df["other_loans"].astype(float)
    income = df["monthly_income"].astype(float)
    obligations = df["emi"].astype(float) + df["other_emi"].astype(float).fillna(0)
    f["obligation_ratio"] = (obligations / income.where(income > 0)).clip(0, 2)
    f["prior_loans"] = df["prior_loans"].astype(float)
    f["income_change"] = df["income_change_pct"].astype(float)
    f["txn_change"] = df["txn_change_pct"].astype(float)
    attempts = df["calls_attempted"].astype(float)
    f["answer_rate"] = (df["calls_answered"].astype(float) / attempts.where(attempts > 0)).clip(0, 1)
    return f[FEATURE_NAMES]


def records_at(panel, t: int, seed: int = 0) -> pd.DataFrame:
    """Raw loan-file columns as a lender would export them at month `t`."""
    rng = np.random.default_rng(seed + t)
    n = len(panel.emi)
    df = pd.DataFrame({name: panel.offset[:, t - 5 + i] for i, name in enumerate(OFFSETS)})
    df["dpd"] = panel.dpd[:, t]
    recent = np.where(panel.new_loan[:, t] > 0, rng.integers(3, 30, n),
                      np.where(panel.new_loan[:, t - 1] > 0, rng.integers(31, 60, n), np.nan))
    df["new_loan_days_ago"] = recent
    df["other_loans"] = panel.others[:, t]
    df["emi"] = panel.emi
    df["other_emi"] = panel.other_emi[:, t]
    df["monthly_income"] = panel.income[:, t - 2:t + 1].mean(axis=1)

    def change(a: np.ndarray) -> np.ndarray:
        before = np.maximum(a[:, t - 5:t - 2].mean(axis=1), 1e-9)
        return np.round(100 * (a[:, t - 2:t + 1].mean(axis=1) / before - 1), 1)

    df["income_change_pct"] = change(panel.income)
    df["txn_change_pct"] = change(panel.txn)
    attempts = rng.integers(3, 9, n)
    df["calls_attempted"] = attempts
    df["calls_answered"] = np.round(attempts * panel.answer[:, t - 1:t + 1].mean(axis=1))
    df["prior_loans"] = panel.prior_loans
    return df
