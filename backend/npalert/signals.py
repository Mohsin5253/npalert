"""Warning signals, recommended actions and plain-language reasons.

Everything here is fixed rules and text templates. No language model is used,
so the same loan always gets the same words.
"""
from __future__ import annotations

import math
from typing import Callable, Dict, List, Optional, Tuple

from .features import FEATURE_NAMES, FEATURES

ACTIONS = {
    "due_date": "Review a 10-day due-date extension",
    "field_visit": "Field visit this week",
    "smaller_emi": "Review smaller instalments",
    "check_in": "Call to check in",
    "update_info": "Request updated financial information",
}


def _ok(v: Optional[float]) -> bool:
    return v is not None and not (isinstance(v, float) and math.isnan(v))


def days_text(v: float) -> str:
    n = abs(round(v))
    unit = "day" if n == 1 else "days"
    if n == 0:
        return "on the due date"
    return f"{n} {unit} early" if v < 0 else f"{n} {unit} late"


# rule -> (family, test, evidence sentence)
Rule = Tuple[str, Callable[[dict], bool], Callable[[dict], str]]
RULES: Dict[str, Rule] = {
    "EMIs paid on the last day": (
        "repayment", lambda f: f["last_day_streak"] >= 3 and f["unpaid_6m"] == 0,
        lambda f: f"Last {int(f['last_day_streak'])} EMIs were paid on the due date or later, not early."),
    "Payments drifting later": (
        "repayment", lambda f: f["pay_trend"] >= 4 and f["unpaid_6m"] == 0,
        lambda f: f"Payments now arrive {round(f['pay_trend'])} days later than they did three months earlier."),
    "EMI not paid in its month": (
        "repayment", lambda f: f["unpaid_6m"] >= 1,
        lambda f: f"{int(f['unpaid_6m'])} of the last 6 EMIs was not paid within its month." if f["unpaid_6m"] == 1
        else f"{int(f['unpaid_6m'])} of the last 6 EMIs were not paid within their month."),
    "New loan taken": (
        "borrower", lambda f: f["new_loan_60d"] >= 1,
        lambda f: "A new loan from another lender appeared in the last 60 days."),
    "High EMI burden": (
        "borrower", lambda f: _ok(f["obligation_ratio"]) and f["obligation_ratio"] >= 0.45,
        lambda f: f"EMIs now take {round(f['obligation_ratio'] * 100)}% of monthly income."),
    "Business income down": (
        "transaction", lambda f: _ok(f["income_change"]) and f["income_change"] <= -15,
        lambda f: f"Business income is down {abs(round(f['income_change']))}% over three months."),
    "Fewer transactions": (
        "transaction", lambda f: _ok(f["txn_change"]) and f["txn_change"] <= -18,
        lambda f: f"Transaction activity is down {abs(round(f['txn_change']))}% over three months."),
    "Hard to reach": (
        "behaviour", lambda f: _ok(f["answer_rate"]) and f["answer_rate"] <= 0.45,
        lambda f: f"Only {round(f['answer_rate'] * 100)}% of recent calls were answered."),
}


def fired(f: dict) -> List[str]:
    return [name for name, (_, test, _) in RULES.items() if test(f)]


def recommend(f: dict, p: Optional[float]) -> str:
    """Choose a suggested action. An officer always decides what actually happens."""
    if not _ok(f["obligation_ratio"]) and (p or 0) >= 0.2:
        return "update_info"
    if _ok(f["answer_rate"]) and f["answer_rate"] <= 0.3:
        return "field_visit"
    if _ok(f["obligation_ratio"]) and f["obligation_ratio"] >= 0.55:
        return "smaller_emi"
    if f["last_day_streak"] >= 3 and f["unpaid_6m"] == 0:
        return "due_date"
    return "check_in"


def sentence(name: str, v: Optional[float], raises: bool) -> str:
    """One plain sentence for a model input, in words a field officer can use."""
    if not _ok(v):
        return f"{FEATURES[name][0]}: not in the loan file, so the model used its default."
    pct = lambda x: f"{abs(round(x))}%"  # noqa: E731
    if name == "pay_recent":
        return f"The last three EMIs came {days_text(v)} on average."
    if name == "pay_trend":
        return f"Payments arrive {abs(round(v))} days {'later' if v > 0 else 'earlier'} than three months ago." if round(v) else "Payment timing has not changed."
    if name == "last_day_streak":
        n = int(v)
        return "The latest EMI was paid early." if n == 0 else f"Paid on the last day or later, {n} {'month' if n == 1 else 'months in a row'}."
    if name == "pay_irregularity":
        return "Payment dates jump around from month to month." if v >= 3 else "Payment dates are regular."
    if name == "unpaid_6m":
        return "Every EMI in the last six months was paid in its month." if v == 0 else f"{int(v)} of the last six EMIs went unpaid in the month they were due."
    if name == "dpd":
        return "Nothing is overdue today." if v == 0 else f"The loan is {int(v)} days past due."
    if name == "new_loan_60d":
        return "Took a new loan in the last 60 days." if v else "No new loan in the last 60 days."
    if name == "other_loans":
        n = int(v)
        return "No other active loans." if n == 0 else f"Has {n} other active {'loan' if n == 1 else 'loans'}."
    if name == "obligation_ratio":
        return f"EMIs take {pct(v * 100)} of monthly income."
    if name == "prior_loans":
        n = int(v)
        return "First loan, so no track record yet." if n == 0 else f"Repaid {n} earlier {'loan' if n == 1 else 'loans'}."
    if name == "income_change":
        return f"Business income is {'down' if v < 0 else 'up'} {pct(v)} over three months." if round(v) else "Business income is steady."
    if name == "txn_change":
        return f"Transaction activity is {'down' if v < 0 else 'up'} {pct(v)} over three months." if round(v) else "Transaction activity is steady."
    return f"Answered {pct(v * 100)} of recent calls."


def explain(features: dict, points: List[float]) -> List[dict]:
    """Model contributions with labels and sentences, largest first."""
    rows = [
        {"feature": n, "label": FEATURES[n][0], "family": FEATURES[n][1], "points": round(pt, 1),
         "value": features[n] if _ok(features[n]) else None, "text": sentence(n, features[n], pt > 0)}
        for n, pt in zip(FEATURE_NAMES, points)
    ]
    return sorted(rows, key=lambda r: -abs(r["points"]))
