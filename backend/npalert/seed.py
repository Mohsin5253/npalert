"""Builds the synthetic demo database and the sample loan file.

Run from backend/:  python -m npalert.seed

Everything is generated from fixed random seeds, so every machine gets the same
portfolio. The four loans from the pitch deck are scored by the same model as
all others. Their *inputs* were searched for so that the model lands on the
deck's sample figures (71%, 58%, 82%, 44%). Nothing overrides a score.
"""
from __future__ import annotations

import json
import sqlite3
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Dict, List

import numpy as np
import pandas as pd

from .auth import hash_password, iso
from .db import DATA_DIR, SCHEMA, SEED_DB, connect
from .drafts import draft
from .engine import get_engine, rupees_at_stake
from .features import OFFSETS, build_features, records_at
from .scoring import AS_OF, MONTHS, month_end, save_prediction, save_signals, score_records, upsert_loan
from .signals import ACTIONS, explain
from .simulate import Panel, simulate

DEMO_PASSWORD = "npalert-demo"  # synthetic workspace only; change users before any real use
DEFAULT_SETTINGS = {
    "bands": {"emerging": 20, "high": 40, "critical": 70},
    "stages": {"sma0": 30, "sma1": 60, "sma2": 90},
    "scoring_paused": False, "pause_reason": "", "mask_names_for_auditors": True,
    "retention_months": 24, "review_days": 7,
}
T = 11  # December 2026
FIRST_SCORED = 5  # June 2026: the first month with six months of payments behind it

FIRST = ("Asif Bharti Chandan Deepa Eknath Farida Ganesh Heena Irfan Jyoti Kavita Laxman Meena Nilesh Parveen Rajesh Salma Tukaram "
         "Usha Vinod Yasmin Anita Balu Chhaya Dilip Fatima Gopal Hemant Imran Jaya Kishor Lata Mahesh Nasreen Prakash Rekha Sunil "
         "Tahira Uttam Vandana Zubeda Ashok Bhavna Dattu Firoz Girija Harish Kamal Mangal Naseem Pooja Ramesh Shobha Sanjay Vimal "
         "Amina Santosh Kusum Javed Nirmala Mary Joseph Gurpreet Lalita Suresh Rukhsana Manoj Savita").split()
LAST = ("Pawar Shaikh Jadhav Gaikwad Khan More Kamble Ansari Patil Shinde D'Souza Yadav Sawant Qureshi Mhatre Gupta Chavan Salunkhe "
        "Koli Siddiqui Bhosale Verma Fernandes Thakur Nikam Pathan Lokhande Singh Rane Waghmare Mishra Sonawane Naik Tambe Kadam").split()
JOBS = ("Tailor,Kirana shop owner,Vegetable vendor,Dairy seller,Beautician,Tea stall owner,Auto driver,Carpenter,Fish seller,"
        "Mobile repairer,Flower seller,Bangle shop owner,Cobbler,Snack cart owner,Potter,Electrician").split(",")
PRODUCTS = ["Micro business loan", "Group loan", "Working capital loan", "Equipment loan"]
BRANCHES = ["Dharavi", "Kurla", "Govandi", "Thane", "Kalyan", "Panvel", "Nashik", "Hadapsar"]
OFFICERS = ["Rohan Kulkarni", "Sadaf Merchant", "Amol Deshpande", "Priti Nair", "Yusuf Contractor", "Gauri Joshi", "Nitin Bhoir",
            "Reshma Pillai", "Sagar Thorat", "Alka Menon", "Danish Mulla", "Vrushali Gokhale", "Pravin Kale", "Mehnaz Kazi",
            "Tushar Wagh", "Leela Iyer"]

# The pitch deck's four loans: 12 months of payment timing and a story for each.
DECK: List[dict] = [
    dict(id="4217", name="Asha", job="Tailor", p=0.71, outstanding=32_400, emi=2_950, tenure=24, mob=12, product="Micro business loan",
         timing=[-7, -6, -7, -6, -5, -6, -5, -4, -3, 0, 0, 0], drop=-20.0, txn=-17.0, others=1, new_month=10, new_days=42,
         calls=(7, 3), prior=1, answer=[.9, .9, .85, .9, .85, .9, .85, .8, .75, .65, .5, .43], action="due_date"),
    dict(id="1093", name="Farooq Chaudhari", job="Fish seller", p=0.58, outstanding=38_000, emi=3_350, tenure=24, mob=11, product="Working capital loan",
         timing=[-4, -5, -3, -4, -2, -3, -2, -1, 0, 1, 2, 2], drop=-9.0, txn=-14.0, others=1, new_month=None, new_days=None,
         calls=(8, 1), prior=0, answer=[.8, .8, .75, .7, .7, .6, .6, .5, .4, .3, .2, .12], action="field_visit"),
    dict(id="2760", name="Sunanda Kharat", job="Snack cart owner", p=0.82, outstanding=24_500, emi=2_700, tenure=18, mob=8, product="Group loan",
         timing=[-3, -2, -3, -1, 0, 1, 2, 3, 4, 6, 7, 9], drop=-12.0, txn=-10.0, others=3, new_month=11, new_days=18,
         calls=(6, 3), prior=0, answer=[.8, .8, .8, .75, .75, .7, .7, .65, .6, .6, .5, .5], action="smaller_emi"),
    dict(id="3318", name="Vikas Jagtap", job="Mobile repairer", p=0.44, outstanding=41_000, emi=3_600, tenure=24, mob=11, product="Equipment loan",
         timing=[-6, -7, -5, -6, -6, -4, -5, -3, -2, -1, 1, 2], drop=-11.0, txn=-8.0, others=1, new_month=None, new_days=None,
         calls=(5, 3), prior=2, answer=[.9, .85, .9, .85, .85, .8, .8, .75, .7, .65, .65, .6], action="check_in"),
]


def deck_panel(d: dict, income: float, other_share: float, txn_change: float) -> dict:
    """Twelve months of history for one deck loan, given its three free inputs."""
    level = np.ones(12)
    after = 1 + d["drop"] / 100
    level[9:] = after
    level[6:9] = 1.0
    txn = np.ones(12) * 50
    txn[9:] = 50 * (1 + txn_change / 100)
    new = np.zeros(12)
    others = np.full(12, float(d["others"]))
    oemi = np.full(12, income * other_share)
    if d["new_month"] is not None:
        new[d["new_month"]] = 1
        others[:d["new_month"]] -= 1
        oemi[:d["new_month"]] *= 0.45
    return dict(offset=np.array(d["timing"], float), dpd=np.zeros(12), income=income * level, txn=txn,
                answer=np.array(d["answer"]), others=others, new_loan=new, other_emi=oemi)


def fit_deck_loan(d: dict) -> dict:
    """Find a plausible income, outside debt and sales activity for which the model gives the deck's figure."""
    engine = get_engine()
    target = d["p"]
    options = [(inc, share, txn) for inc in np.arange(9_000, 24_000, 500) for share in np.arange(0.0, 0.42, 0.01)
               for txn in d["txn"] + np.array([0, -3, 3, -6, 6, -9])]
    options = [(float(a), float(b), float(c)) for a, b, c in options]
    frames = []
    for inc, share, txn in options:
        h = deck_panel(d, inc, share, txn)
        frames.append({
            **{c: d["timing"][6 + i] for i, c in enumerate(OFFSETS)}, "dpd": 0.0, "new_loan_days_ago": d["new_days"] if d["new_days"] else np.nan,
            "other_loans": d["others"], "emi": d["emi"], "other_emi": h["other_emi"][T], "monthly_income": h["income"][9:].mean(),
            "income_change_pct": d["drop"], "txn_change_pct": txn, "calls_attempted": d["calls"][0], "calls_answered": d["calls"][1],
            "prior_loans": d["prior"]})
    frame = pd.DataFrame(frames)
    scored = score_records(frame)["rows"]
    match = [i for i, r in enumerate(scored) if r["p"] == target and r["action"] == d["action"] and options[i][1] > 0.02]
    if not match:
        near = sorted({r["p"] for r in scored})
        raise RuntimeError(f"No inputs give {target:.0%} for loan {d['id']} with {engine.version}; reachable: {near}")
    # Of the many solutions, prefer the one nearest a typical income.
    best = min(match, key=lambda i: (abs(options[i][2] - d["txn"]), abs(options[i][0] - 15_500)))
    return {"panel": deck_panel(d, *options[best]), "record": frames[best]}


def append_deck(panel: Panel, fits: List[dict]) -> Panel:
    grow = lambda name: np.vstack([getattr(panel, name), *[f["panel"][name][None, :] for f in fits]])  # noqa: E731
    return Panel(offset=grow("offset"), dpd=grow("dpd"), income=grow("income"), txn=grow("txn"), answer=grow("answer"),
                 others=grow("others"), new_loan=grow("new_loan"), other_emi=grow("other_emi"),
                 emi=np.append(panel.emi, [d["emi"] for d in DECK]), prior_loans=np.append(panel.prior_loans, [d["prior"] for d in DECK]))


def pick(panel: Panel, n: int, seed: int) -> np.ndarray:
    """Choose loans so the overdue mix resembles a working lender, not the raw simulation."""
    rng = np.random.default_rng(seed)
    d = panel.dpd[:, T]
    mix = [(d == 0, 0.945), ((d > 0) & (d <= 30), 0.027), ((d > 30) & (d <= 60), 0.011), ((d > 60) & (d <= 90), 0.007), (d > 90, 0.010)]
    counts = [int(round(n * s)) for _, s in mix]
    counts[0] += n - sum(counts)  # rounding must not change the portfolio size
    chosen = np.concatenate([rng.choice(np.where(m)[0], c, replace=False) for (m, _), c in zip(mix, counts)])
    return rng.permutation(chosen)


def subset(panel: Panel, idx: np.ndarray) -> Panel:
    return Panel(**{k: v[idx] for k, v in vars(panel).items()})


def outstanding_path(emi: float, tenure: int, mob: int, dpd: np.ndarray) -> np.ndarray:
    """Amount owed each month: value of remaining EMIs at 1.9% a month, plus missed ones."""
    left = tenure - (mob - T + np.arange(12))
    owed = emi * (1 - 1.019 ** -np.maximum(left, 0)) / 0.019
    return owed + np.ceil(dpd / 30) * emi


def build_seed(path: Path = SEED_DB) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.exists():
        path.unlink()
    con = connect(path)
    con.executescript(SCHEMA)
    rng = np.random.default_rng(44)
    stamp = iso(datetime(2026, 12, 31, 18, 30, tzinfo=timezone.utc))
    version = get_engine().version

    con.executemany("INSERT INTO organizations VALUES (?,?,?,?)", [
        (1, "Tarang Setu Finance", "Mumbai", json.dumps(DEFAULT_SETTINGS)),
        (2, "Neelgiri Sahayog Credit", "Coimbatore", json.dumps(DEFAULT_SETTINGS))])
    con.executemany("INSERT INTO branches (id, org_id, name) VALUES (?,?,?)",
                    [(i + 1, 1, b) for i, b in enumerate(BRANCHES)] + [(21, 2, "Gandhipuram"), (22, 2, "Ooty Road")])
    pw = hash_password(DEMO_PASSWORD)
    staff = [(1, "admin", "Kiran Sabnis", "admin", None), (2, "cro", "Meera Raghavan", "cro", None),
             (3, "analyst", "Arjun Phadke", "analyst", None), (4, "manager", "Shalini Bose", "manager", None),
             (5, "auditor", "Farhan Lokhandwala", "auditor", None)]
    staff += [(10 + i, "officer" if i == 0 else f"officer{i + 1}", n, "officer", i // 2 + 1) for i, n in enumerate(OFFICERS)]
    staff += [(40, "officer.cbe", "Ilango Subramani", "officer", 21), (41, "officer.ooty", "Revathi Balan", "officer", 22)]
    con.executemany("INSERT INTO users (id, username, name, role, branch_id, password_hash) VALUES (?,?,?,?,?,?)", [(*s, pw) for s in staff])
    con.executemany("INSERT INTO memberships VALUES (?,?)", [(s[0], 1) for s in staff if s[0] < 40] + [(1, 2), (2, 2), (40, 2), (41, 2)])
    con.executemany("INSERT INTO model_versions VALUES (?,?,?,?)", [
        (version, get_engine().card["trained_on"], "active", "Trained on simulated loans. Thirteen inputs, with direction limits and an uncertainty range."),
        ("npalert-lgbm-2.0.0", "", "planned", "Same pipeline, trained on the public Home Credit data."),
        ("npalert-lgbm-3.0.0", "", "planned", "Retrained and validated on a pilot lender's own loans.")])

    fits = [fit_deck_loan(d) for d in DECK]
    world = simulate(40_000, 12, seed=777, stress=1.08)
    chosen = pick(world, 1_196 + 57, seed=5)
    panel = append_deck(subset(world, chosen), fits)
    n = len(panel.emi)
    sample_rows = seed_org(con, 1, panel, n_live=1_196, rng=rng, stamp=stamp, fits=fits, branches=list(range(1, 9)))
    small = subset(world, pick(world, 140, seed=6))
    seed_org(con, 2, small, n_live=140, rng=rng, stamp=stamp, fits=[], branches=[21, 22], first_id=70_000)
    seed_cases(con, rng)
    con.commit()
    con.execute("VACUUM")
    con.close()
    write_sample_csv(sample_rows)


def seed_org(con: sqlite3.Connection, org: int, panel: Panel, n_live: int, rng, stamp: str, fits: List[dict], branches: List[int],
             first_id: int = 0) -> pd.DataFrame:
    n = len(panel.emi)
    deck_at = {n - len(fits) + i: d for i, d in enumerate(DECK)} if fits else {}
    held_back = set(range(n_live, n - len(fits)))  # new loans that only arrive through the sample CSV

    records: Dict[int, pd.DataFrame] = {t: records_at(panel, t, seed=org) for t in range(FIRST_SCORED, 12)}
    for i, k in enumerate(deck_at):
        for c, v in fits[i]["record"].items():
            records[T].loc[k, c] = v
    gaps = rng.random((n, 3)) < [0.05, 0.04, 0.05]  # real files have missing fields
    for k in deck_at:
        gaps[k] = False
    records[T].loc[gaps[:, 0], ["monthly_income", "income_change_pct"]] = np.nan
    records[T].loc[gaps[:, 1], "txn_change_pct"] = np.nan
    records[T].loc[gaps[:, 2], ["calls_attempted", "calls_answered"]] = np.nan
    scored = {t: score_records(r) for t, r in records.items()}

    taken = {d["id"] for d in DECK}
    pool = [str(v) for v in rng.permutation(np.arange(1_001, 9_999)) if str(v) not in taken] if org == 1 else [str(first_id + i) for i in range(1, n + 1)]
    sample: List[dict] = []
    for k in range(n):
        d = deck_at.get(k)
        latest = records[T].iloc[k]
        loan_id = d["id"] if d else pool[k]
        in_csv = k in held_back or bool(d)
        branch = 1 if in_csv else int(rng.choice(branches, p=[.16, .15, .13, .14, .12, .1, .1, .1] if org == 1 else None))
        officer = (10 + (branch - 1) * 2 + int(rng.integers(0, 2))) if org == 1 else branch + 19
        if d:
            officer = 10
        tenure = d["tenure"] if d else int(rng.choice([18, 24, 24, 24, 36]))
        mob = d["mob"] if d else int(rng.integers(12, tenure - 1))
        emi = float(panel.emi[k])
        owed = outstanding_path(emi, tenure, mob, panel.dpd[k])
        scale = 1.0
        row = scored[T]["rows"][k]
        if d:
            owed = owed * d["outstanding"] / owed[T]
        else:
            # Keep money ratios intact but cap loan size, so the deck's four loans stay the
            # largest rupees at stake among performing loans. Ratios drive the score, so it does not move.
            cap = 17_800 * (0.55 + 0.45 * rng.random())
            if latest["dpd"] == 0 and row["p"] and owed[T] * row["p"] > cap:
                scale = cap / (owed[T] * row["p"])
            elif latest["dpd"] > 0 and owed[T] > 32_000:
                scale = 32_000 * (0.6 + 0.4 * rng.random()) / owed[T]
            owed = np.round(owed * scale / 100) * 100
        emi = emi if d else round(emi * scale / 10) * 10
        principal = float(round(emi * (1 - 1.019 ** -tenure) / 0.019 / 1000) * 1000)
        raw = {c: latest[c] for c in latest.index if c != "emi"}
        for c in ("other_emi", "monthly_income"):
            raw[c] = round(float(raw[c]) * scale) if not np.isnan(raw[c]) else np.nan
        name = d["name"] if d else f"{rng.choice(FIRST)} {rng.choice(LAST)}"
        job = d["job"] if d else str(rng.choice(JOBS))
        product = d["product"] if d else str(rng.choice(PRODUCTS, p=[.38, .27, .22, .13]))
        due_day = 10 if d else int(rng.choice([5, 10, 15]))
        values = {"org_id": org, "id": loan_id, "branch_id": branch, "officer_id": officer, "product": product, "principal": principal,
                  "outstanding": float(d["outstanding"] if d else owed[T]), "emi": emi, "tenure": tenure, "months_on_book": mob,
                  "due_day": due_day, **raw, "dpd": int(latest["dpd"]), "source": "Demo seed", "updated_at": stamp}
        if in_csv:
            sample.append({**values, "borrower_name": name, "occupation": job, "branch": BRANCHES[branch - 1]})
        if k in held_back:
            continue
        if org == 1 and branch == 1 and not d and len([s for s in sample if s.get("known")]) < 56:
            sample.append({**values, "borrower_name": name, "occupation": job, "branch": BRANCHES[0], "known": True})

        # Re-score after rounding so the stored score always matches the stored record.
        final = score_records(pd.DataFrame([values]))
        row = final["rows"][0]
        cur = con.execute("INSERT INTO borrowers (org_id, name, occupation, phone_last4) VALUES (?,?,?,?)", (org, name, job, f"{rng.integers(0, 10_000):04d}"))
        values.update(borrower_id=cur.lastrowid, action=row["action"])
        upsert_loan(con, values)
        con.executemany("INSERT INTO repayments VALUES (?,?,?,?,?,?,?,?,?)", [
            (org, loan_id, MONTHS[t], float(panel.offset[k, t]), int(panel.dpd[k, t]), round(float(owed[t])), round(float(panel.income[k, t] * scale)),
             float(panel.txn[k, t]), round(float(panel.answer[k, t]), 2)) for t in range(12) if d is None or t > T - d["mob"]])
        for t in range(FIRST_SCORED, 12):
            save_prediction(con, org, loan_id, MONTHS[t], row if t == T else scored[t]["rows"][k], final, iso(datetime.combine(month_end(MONTHS[t]), datetime.min.time(), timezone.utc)))
        if row["p"] is not None and row["fired"]:
            first = {}
            for rule in row["fired"]:
                t = T
                while t > FIRST_SCORED and rule in scored[t - 1]["rows"][k]["fired"]:
                    t -= 1
                first[rule] = MONTHS[t]
            save_signals(con, org, loan_id, row, first)
    return pd.DataFrame(sample)


def seed_cases(con: sqlite3.Connection, rng) -> None:
    """Past casework whose outcomes agree with what each loan actually did next."""
    version = get_engine().version
    deck_ids = tuple(d["id"] for d in DECK)
    rows = con.execute(
        "SELECT l.*, b.name, b.occupation, p.p AS p_now, MIN(q.month) AS flagged, q.p AS p_then, q.points AS points_then, r.outstanding AS owed_then "
        "FROM loans l JOIN borrowers b ON b.id = l.borrower_id JOIN predictions p ON p.org_id=l.org_id AND p.loan_id=l.id AND p.month='2026-12' "
        "JOIN predictions q ON q.org_id=l.org_id AND q.loan_id=l.id AND q.month IN ('2026-07','2026-08','2026-09','2026-10','2026-11') "
        "JOIN repayments r ON r.org_id=l.org_id AND r.loan_id=l.id AND r.month=q.month "
        f"WHERE l.org_id=1 AND q.p >= 0.28 AND r.dpd=0 AND l.id NOT IN ({','.join('?' * len(deck_ids))}) GROUP BY l.id ORDER BY flagged, l.id", deck_ids).fetchall()
    chosen = [rows[i] for i in sorted(rng.permutation(len(rows))[:52])]
    stages = ["closed"] * 22 + ["outcome_recorded"] * 5 + ["follow_up_scheduled"] * 8 + ["approved"] * 4 + ["intervention_proposed"] * 6 + ["under_review"] * 4 + ["alert_detected"] * 3
    order = ["alert_detected", "under_review", "intervention_proposed", "approved", "follow_up_scheduled", "outcome_recorded", "closed"]

    def log(at: datetime, uid, actor, action, entity, entity_id, detail, mv=None) -> None:
        con.execute("INSERT INTO audit (org_id, at, user_id, actor, action, entity, entity_id, detail, model_version) VALUES (1,?,?,?,?,?,?,?,?)",
                    (iso(at), uid, actor, action, entity, entity_id, detail, mv))

    for m in MONTHS[FIRST_SCORED:]:
        at = datetime.combine(month_end(m), datetime.min.time(), timezone.utc) + timedelta(hours=14)
        count = con.execute("SELECT COUNT(*) FROM predictions WHERE org_id=1 AND month=? AND p IS NOT NULL", (m,)).fetchone()[0]
        log(at, 3, "Arjun Phadke", "data.imported", "import", m, f"Month-end loan file loaded for {m}.")
        log(at + timedelta(minutes=2), None, "NPAlert", "scores.generated", "model", m, f"{count} loans scored.", version)

    names = {r["id"]: r["name"] for r in con.execute("SELECT id, name FROM users")}
    for r, stage in zip(chosen, stages):
        depth = order.index(stage)
        opened = datetime.combine(month_end(r["flagged"]), datetime.min.time(), timezone.utc) + timedelta(days=int(rng.integers(1, 6)), hours=int(rng.integers(4, 11)))
        if depth < 5:  # anything still open is recent work
            first, last = (24, 31) if depth < 3 else (5, 19)
            opened = datetime(2026, 12, int(rng.integers(first, last)), int(rng.integers(4, 11)), tzinfo=timezone.utc)
        points = json.loads(r["points_then"])
        reasons = [e["text"] for e in explain(features_from(con, r), points)[:3] if e["points"] > 0] or ["Risk rose over the last three months."]
        p = r["p_then"] if depth >= 5 else r["p_now"] or r["p_then"]
        priority = "critical" if p >= .7 else "high" if p >= .4 else "medium"
        due = (opened + timedelta(days=7)).date().isoformat()
        paid = r["dpd"] == 0
        outcome = None
        if depth >= 5:
            outcome = "Paid on time since" if paid and (r["p_now"] or 1) < r["p_then"] else "Still paying, risk unchanged" if paid else "Went overdue"
        closed = opened + timedelta(days=int(rng.integers(18, 27))) if depth == 6 else None
        owed = r["owed_then"] if depth >= 5 else r["outstanding"]
        cid = con.execute(
            "INSERT INTO cases (org_id, loan_id, stage, priority, owner_id, officer_id, reasons, due_on, risk_at_open, outstanding_at_open, created_at, closed_at, outcome) "
            "VALUES (1,?,?,?,?,?,?,?,?,?,?,?,?)",
            (r["id"], stage, priority, 4, r["officer_id"], json.dumps(reasons), due, p, owed, iso(opened), iso(closed) if closed else None, outcome)).lastrowid
        officer = names[r["officer_id"]]
        log(opened, r["officer_id"], officer, "case.opened", "case", str(cid), f"Case opened for LOAN {r['id']} at {p:.0%} risk.", version)
        con.execute("UPDATE signals SET status='case', acted_by=?, acted_at=? WHERE org_id=1 AND loan_id=?", (r["officer_id"], iso(opened), r["id"]))
        if depth >= 1:
            log(opened + timedelta(hours=3), r["officer_id"], officer, "case.stage", "case", str(cid), "Moved to Under review.")
        if depth >= 2:
            changed = rng.random() < 0.2
            action = str(rng.choice([a for a in ACTIONS if a != r["action"]])) if changed else r["action"]
            lang = str(rng.choice(["en", "hi", "mr"], p=[.2, .45, .35]))
            dismissed = depth == 6 and rng.random() < 0.12
            status = "proposed" if depth == 2 else "dismissed" if dismissed else "approved"
            at = opened + timedelta(days=1)
            decided = at + timedelta(hours=int(rng.integers(3, 30))) if depth > 2 else None
            con.execute(
                "INSERT INTO interventions (org_id, case_id, recommended, action, language, message, edited, status, model_version, proposed_by, proposed_at, decided_by, decided_at, decision_note) "
                "VALUES (1,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                (cid, r["action"], action, lang, draft(action, lang, r["name"], r["id"], r["emi"], r["due_day"]), 0, status, version, r["officer_id"], iso(at),
                 4 if decided else None, iso(decided) if decided else None, "Borrower already reached by the branch." if dismissed else ""))
            log(at, r["officer_id"], officer, "intervention.proposed", "case", str(cid), ACTIONS[action] + (f" (model suggested: {ACTIONS[r['action']]})" if changed else ""), version)
            if decided:
                log(decided, 4, names[4], f"intervention.{status}", "case", str(cid), ACTIONS[action])
        if depth >= 4:
            due_on = (opened + timedelta(days=12)).date() if depth > 4 else date(2027, 1, int(rng.integers(22, 31)))
            con.execute("INSERT INTO follow_ups (org_id, case_id, due_on, note, done_at, result) VALUES (1,?,?,?,?,?)",
                        (cid, due_on.isoformat(), "Check the next EMI and speak to the borrower.", iso(opened + timedelta(days=13)) if depth > 4 else None, outcome))
            log(opened + timedelta(days=3), r["officer_id"], officer, "case.follow_up", "case", str(cid), f"Follow-up set for {due_on.isoformat()}.")
        if depth >= 5:
            log(opened + timedelta(days=14), r["officer_id"], officer, "case.outcome", "case", str(cid), outcome or "")
        if closed:
            log(closed, 4, names[4], "case.closed", "case", str(cid), "Case closed.")


def features_from(con, r) -> dict:
    from .scoring import features_of

    return features_of(dict(r))


CSV_COLUMNS = ["loan_id", "borrower_name", "occupation", "branch", "product", "principal", "outstanding", "emi", "tenure_months", "months_on_book",
               "due_day", *OFFSETS, "dpd", "new_loan_days_ago", "other_loans", "other_emi", "monthly_income", "income_change_pct", "txn_change_pct",
               "calls_attempted", "calls_answered", "prior_loans"]


def write_sample_csv(rows: pd.DataFrame) -> None:
    """A realistic export: 117 good rows, plus three deliberate mistakes to show the checks working."""
    df = rows.rename(columns={"tenure": "tenure_months"}).copy()
    df["loan_id"] = "LOAN " + df["id"].astype(str)
    df = df.sort_values("loan_id").reset_index(drop=True)[CSV_COLUMNS]
    bad = df[~df["loan_id"].isin([f"LOAN {d['id']}" for d in DECK])].iloc[[10, 30, 50]].copy()
    bad.iloc[1, bad.columns.get_loc("loan_id")] = "LOAN 9990"
    bad.iloc[1, bad.columns.get_loc("outstanding")] = -12_500
    bad.iloc[2, bad.columns.get_loc("loan_id")] = "LOAN 9991"
    bad["dpd"] = bad["dpd"].astype(object)
    bad.iloc[2, bad.columns.get_loc("dpd")] = "unknown"
    out = pd.concat([df, bad], ignore_index=True)  # bad.iloc[0] is an exact duplicate
    out.to_csv(DATA_DIR / "sample_dharavi_december.csv", index=False)


if __name__ == "__main__":
    build_seed()
    c = connect(SEED_DB)
    for t in ("loans", "predictions", "signals", "cases", "interventions", "audit"):
        print(t, c.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0])
    for r in c.execute("SELECT l.id, b.name, p.p, p.lo, p.hi, l.outstanding, l.action, l.dpd FROM loans l JOIN borrowers b ON b.id=l.borrower_id "
                       "JOIN predictions p ON p.org_id=l.org_id AND p.loan_id=l.id AND p.month='2026-12' WHERE l.org_id=1 AND l.dpd=0 ORDER BY p.p*l.outstanding DESC LIMIT 7"):
        print(dict(r), rupees_at_stake(r["outstanding"], r["p"]))
