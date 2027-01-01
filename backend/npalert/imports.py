"""CSV import: read, map columns, check every row, score, rank, save."""
from __future__ import annotations

import io
import time
from typing import Dict, List, Optional, Tuple

import numpy as np
import pandas as pd

from .auth import iso
from .engine import rupees_at_stake
from .features import OFFSETS
from .scoring import MONTHS, RAW, save_prediction, save_signals, score_records, upsert_loan

MAX_BYTES = 5 * 1024 * 1024
MAX_ROWS = 20_000

# field -> (label, required, kind, low, high, other names seen in lender exports)
FIELDS: Dict[str, tuple] = {
    "loan_id": ("Loan ID", True, "text", None, None, ["loan no", "loan number", "account no", "account number", "lan"]),
    "borrower_name": ("Borrower name", True, "text", None, None, ["customer name", "client name", "name", "member name"]),
    "branch": ("Branch", True, "text", None, None, ["branch name", "unit"]),
    "outstanding": ("Outstanding amount", True, "number", 1, 1e8, ["pos", "principal outstanding", "balance", "amount owed", "os"]),
    "emi": ("EMI", True, "number", 1, 1e7, ["instalment", "installment", "emi amount"]),
    "dpd": ("Days past due", True, "number", 0, 3650, ["days past due", "overdue days"]),
    **{name: (f"Payment timing, {6 - i} months ago" if i < 5 else "Payment timing, latest EMI", i >= 3, "number", -60, 60,
              [f"timing m{6 - i}", f"payment days m{6 - i}"]) for i, name in enumerate(OFFSETS)},
    "occupation": ("Occupation", False, "text", None, None, ["business", "business type"]),
    "product": ("Product", False, "text", None, None, ["loan type", "scheme"]),
    "principal": ("Amount lent", False, "number", 0, 1e8, ["disbursed amount", "loan amount", "sanctioned amount"]),
    "tenure_months": ("Tenure in months", False, "number", 1, 360, ["tenure", "term"]),
    "months_on_book": ("Months since disbursal", False, "number", 0, 360, ["mob", "age"]),
    "due_day": ("EMI due day", False, "number", 1, 31, ["due date day"]),
    "new_loan_days_ago": ("Days since newest outside loan", False, "number", 0, 3650, ["days since new loan"]),
    "other_loans": ("Other active loans", False, "number", 0, 50, ["bureau loans", "active loans"]),
    "other_emi": ("EMI owed to others", False, "number", 0, 1e7, ["bureau emi"]),
    "monthly_income": ("Monthly income", False, "number", 0, 1e8, ["income"]),
    "income_change_pct": ("Income change, 3 months (%)", False, "number", -100, 500, ["income change"]),
    "txn_change_pct": ("Transaction change, 3 months (%)", False, "number", -100, 500, ["txn change", "transaction change"]),
    "calls_attempted": ("Calls made, 30 days", False, "number", 0, 500, ["calls made"]),
    "calls_answered": ("Calls answered, 30 days", False, "number", 0, 500, ["calls picked"]),
    "prior_loans": ("Earlier loans repaid", False, "number", 0, 50, ["loan cycle", "previous loans"]),
}


class ImportProblem(ValueError):
    """A problem with the file that the user can fix. Its message is shown as is."""


def read_csv(content: bytes) -> pd.DataFrame:
    if len(content) > MAX_BYTES:
        raise ImportProblem("This file is larger than 5 MB. Split it by branch and import each part.")
    text: Optional[str] = None
    for encoding in ("utf-8-sig", "cp1252"):
        try:
            text = content.decode(encoding)
            break
        except UnicodeDecodeError:
            continue
    if text is None or "\x00" in text:
        raise ImportProblem("This does not look like a CSV file. Export it again as CSV (comma separated).")
    try:
        df = pd.read_csv(io.StringIO(text), dtype=str, skip_blank_lines=True, keep_default_na=False)
    except (pd.errors.ParserError, pd.errors.EmptyDataError) as exc:
        raise ImportProblem("The file could not be read as CSV. Check that every row has the same number of columns.") from exc
    df.columns = [str(c).strip() for c in df.columns]
    if df.empty:
        raise ImportProblem("The file has a header but no loans.")
    if len(df) > MAX_ROWS:
        raise ImportProblem(f"The file has {len(df):,} rows. The limit is {MAX_ROWS:,}.")
    if df.columns.duplicated().any():
        raise ImportProblem("Two columns share the same name. Rename one and try again.")
    return df


def guess_mapping(columns: List[str]) -> Dict[str, Optional[str]]:
    plain = lambda s: " ".join(s.lower().replace("_", " ").replace("-", " ").split())  # noqa: E731
    found = {plain(c): c for c in columns}
    return {f: next((found[plain(k)] for k in [f, spec[0], *spec[5]] if plain(k) in found), None) for f, spec in FIELDS.items()}


def validate(df: pd.DataFrame, mapping: Dict[str, Optional[str]], branches: Dict[str, int]) -> Tuple[pd.DataFrame, dict]:
    """Return (clean rows, report). Bad rows are left out and listed; the rest continue."""
    missing = [FIELDS[f][0] for f in FIELDS if FIELDS[f][1] and mapping.get(f) not in df.columns]
    if missing:
        raise ImportProblem("Match these required columns first: " + ", ".join(missing) + ".")
    clean = pd.DataFrame(index=df.index)
    issues: List[dict] = []
    bad = pd.Series(False, index=df.index)

    def flag(mask: pd.Series, field: str, problem: str, fatal: bool) -> None:
        for i in df.index[mask]:
            column = mapping.get(field)
            issues.append({"row": int(i) + 2, "loan": str(df.at[i, mapping["loan_id"]]), "field": FIELDS[field][0],
                           "value": str(df.at[i, column])[:40] if column else "", "problem": problem, "level": "error" if fatal else "warning"})
        if fatal:
            bad.loc[mask] = True

    for field, (label, required, kind, low, high, _) in FIELDS.items():
        column = mapping.get(field)
        if column not in df.columns:
            clean[field] = np.nan if kind == "number" else ""
            continue
        text = df[column].str.strip()
        if kind == "text":
            clean[field] = text.str.slice(0, 80)
            if required:
                flag(text == "", field, f"{label} is empty", True)
            continue
        number = pd.to_numeric(text.str.replace("[,₹%]", "", regex=True), errors="coerce").replace([np.inf, -np.inf], np.nan)
        empty = text == ""
        flag(number.isna() & ~empty, field, "Not a number", required)
        outside = number.notna() & ((number < low) | (number > high))
        flag(outside, field, f"Outside the allowed range {low:,.0f} to {high:,.0f}", required)
        clean[field] = number.mask(outside)
        if required:
            flag(empty, field, f"{label} is empty", True)

    clean["loan_id"] = clean["loan_id"].str.upper().str.replace(r"^LOAN[\s\-_]*", "", regex=True)
    flag(~clean["loan_id"].str.fullmatch(r"[A-Z0-9\-]{1,24}") & (clean["loan_id"] != ""), "loan_id", "Use letters, digits and dashes only", True)
    duplicates = clean["loan_id"].duplicated(keep="first") & ~bad
    flag(duplicates, "loan_id", "Duplicate of an earlier row, so it was skipped", True)
    known = {b.lower(): i for b, i in branches.items()}
    clean["branch_id"] = clean["branch"].str.lower().map(known)
    flag(clean["branch_id"].isna() & (clean["branch"] != ""), "branch", "No branch with this name in your organization", True)
    flag((clean["calls_answered"] > clean["calls_attempted"]), "calls_answered", "More calls answered than made, so call data was ignored", False)
    clean.loc[clean["calls_answered"] > clean["calls_attempted"], ["calls_attempted", "calls_answered"]] = np.nan

    good = clean[~bad]
    completeness = [{"field": FIELDS[f][0], "required": FIELDS[f][1], "mapped": mapping.get(f) in df.columns,
                     "filled": round(float((good[f].notna() & (good[f] != "")).mean()), 3) if len(good) else 0.0}
                    for f in FIELDS if f != "new_loan_days_ago"]  # blank there simply means "no new loan"
    return good.reset_index(drop=True), {
        "rows": len(df), "ok": int((~bad).sum()), "bad": int(bad.sum()), "duplicates": int(duplicates.sum()),
        "warnings": sum(i["level"] == "warning" for i in issues), "issues": sorted(issues, key=lambda i: i["row"])[:500], "completeness": completeness,
    }


def process(con, org: int, df: pd.DataFrame, mapping: dict, filename: str) -> dict:
    """Run the full pipeline and save the result. Returns stage timings and a summary."""
    stages: List[dict] = []
    clock = time.perf_counter()

    def done(name: str, detail: str) -> None:
        nonlocal clock
        t = time.perf_counter()
        stages.append({"name": name, "ms": round((t - clock) * 1000, 1), "detail": detail})
        clock = t

    branches = {r["name"]: r["id"] for r in con.execute("SELECT id, name FROM branches WHERE org_id=?", (org,))}
    good, report = validate(df, mapping, branches)
    if good.empty:
        raise ImportProblem("No row passed the checks, so nothing was imported.")
    done("Data validation", f"{report['ok']} of {report['rows']} rows passed")

    from .features import FEATURE_NAMES, build_features
    from .engine import get_engine

    build_features(good)
    done("Feature processing", f"{len(FEATURE_NAMES)} inputs built per loan")
    get_engine()
    result = score_records(good)
    rows = result["rows"]
    done("Risk prediction", f"{sum(r['p'] is not None for r in rows)} loans scored by {result['version']}")

    at = iso()
    existing = {r["id"]: dict(r) for r in con.execute("SELECT * FROM loans WHERE org_id=?", (org,))}
    officers: Dict[int, List[int]] = {}
    for r in con.execute("SELECT u.id, u.branch_id FROM users u JOIN memberships m ON m.user_id=u.id WHERE m.org_id=? AND u.role='officer' AND u.active=1 ORDER BY u.id", (org,)):
        officers.setdefault(r["branch_id"], []).append(r["id"])
    added: List[str] = []
    for i, rec in enumerate(good.to_dict("records")):
        row, loan_id, old = rows[i], rec["loan_id"], existing.get(rec["loan_id"])
        if old:
            borrower = old["borrower_id"]
            con.execute("UPDATE borrowers SET name=?, occupation=COALESCE(NULLIF(?,''), occupation) WHERE id=? AND org_id=?", (rec["borrower_name"], rec["occupation"], borrower, org))
            officer = old["officer_id"]
        else:
            borrower = con.execute("INSERT INTO borrowers (org_id, name, occupation, phone_last4) VALUES (?,?,?,?)", (org, rec["borrower_name"], rec["occupation"] or "Not given", "----")).lastrowid
            team = officers.get(int(rec["branch_id"]), [])
            officer = team[i % len(team)] if team else None
            added.append(loan_id)
        keep = lambda key, default: default if pd.isna(rec[key]) else int(rec[key])  # noqa: E731
        upsert_loan(con, {
            "org_id": org, "id": loan_id, "borrower_id": borrower, "branch_id": int(rec["branch_id"]), "officer_id": officer,
            "product": rec["product"] or "Not given", "principal": rec["outstanding"] if pd.isna(rec["principal"]) else rec["principal"],
            "outstanding": rec["outstanding"], "emi": rec["emi"], "tenure": keep("tenure_months", 0), "months_on_book": keep("months_on_book", 0),
            "due_day": keep("due_day", 10), **{c: rec[c] for c in RAW}, "dpd": int(rec["dpd"]), "action": row["action"], "source": filename, "updated_at": at})
        for k, c in enumerate(OFFSETS):
            last = k == 5
            con.execute(
                "INSERT INTO repayments (org_id, loan_id, month, timing, dpd, outstanding, income) VALUES (?,?,?,?,?,?,?) "
                "ON CONFLICT (org_id, loan_id, month) DO UPDATE SET timing=excluded.timing, dpd=COALESCE(excluded.dpd, dpd), outstanding=COALESCE(excluded.outstanding, outstanding)",
                (org, loan_id, MONTHS[6 + k], None if pd.isna(rec[c]) else rec[c], int(rec["dpd"]) if last else None, rec["outstanding"] if last else None,
                 None if pd.isna(rec["monthly_income"]) or not last else rec["monthly_income"]))
        save_prediction(con, org, loan_id, MONTHS[-1], row, result, at)
        if row["p"] is not None:
            save_signals(con, org, loan_id, row)
    done("Explainability", f"{sum(len(r['fired']) for r in rows)} warning signals with reasons")

    performing = [(rupees_at_stake(rec["outstanding"], r["p"]), rec["loan_id"], rec["borrower_name"], r["p"], rec["outstanding"])
                  for rec, r in zip(good.to_dict("records"), rows) if rec["dpd"] == 0 and r["p"] is not None]
    performing.sort(reverse=True)
    done("Exposure ranking", "Ranked by amount owed × chance of NPA")
    flagged = [x for x in performing if x[3] >= 0.2]
    done("Action queue", f"{len(flagged)} performing loans need a look")
    return {"stages": stages, "report": {k: v for k, v in report.items()}, "added": len(added), "updated": len(good) - len(added),
            "flagged": len(flagged), "engine": result["engine"],
            "top": [{"loan": t[1], "name": t[2], "p": t[3], "outstanding": t[4], "stake": t[0]} for t in performing[:5]]}
