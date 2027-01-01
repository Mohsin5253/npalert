"""HTTP API. Permissions, organization isolation and name masking are all enforced here."""
from __future__ import annotations

import json
import logging
import os
import time
from collections import defaultdict, deque
from contextlib import asynccontextmanager
from datetime import date
from pathlib import Path
from typing import Dict, List, Optional

import numpy as np
import pandas as pd
from fastapi import Depends, FastAPI, File, HTTPException, Query, Request, Response, UploadFile
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel, Field

from . import auth, imports, sandbox
from .db import DATA_DIR, LIVE_DB, connect, restore_seed, transaction
from .drafts import TEMPLATES, draft
from .engine import get_engine, rupees_at_stake
from .features import EXCLUDED, FEATURES, build_features
from .scoring import AS_OF, MONTHS, RAW, features_of
from .signals import ACTIONS, explain

logging.basicConfig(level=os.getenv("NPALERT_LOG_LEVEL", "INFO"), format='{"time":"%(asctime)s","level":"%(levelname)s","message":"%(message)s"}')
log = logging.getLogger("npalert")
DEMO_MODE = os.getenv("NPALERT_DEMO_MODE", "1") == "1"
COOKIE = "npalert_session"
WEB = Path(os.getenv("NPALERT_WEB_DIR", Path(__file__).resolve().parent.parent.parent / "frontend" / "dist"))
STAGES = ["alert_detected", "under_review", "intervention_proposed", "approved", "follow_up_scheduled", "outcome_recorded", "closed"]
STAGE_NAMES = ["Alert detected", "Under review", "Intervention proposed", "Approved", "Follow-up scheduled", "Outcome recorded", "Closed"]
OUTCOMES = ["Paid on time since", "Still paying, risk unchanged", "New terms agreed", "Could not reach borrower", "Went overdue", "No action needed"]

@asynccontextmanager
async def prepare(_: FastAPI):
    """First start: create the live database from the seed, and load the model once."""
    if not LIVE_DB.exists():
        restore_seed()
    get_engine()
    yield


app = FastAPI(title="NPAlert API", version="1.0.0", lifespan=prepare, docs_url=None, redoc_url=None, openapi_url="/api/openapi.json")
app.add_middleware(GZipMiddleware, minimum_size=2000)
_attempts: Dict[str, deque] = defaultdict(deque)


@app.middleware("http")
async def guard(request: Request, call_next):
    """Block cross-site writes, add security headers, and never leak a stack trace."""
    started = time.perf_counter()
    if request.method not in ("GET", "HEAD", "OPTIONS") and request.headers.get("x-npalert") != "1":
        return JSONResponse({"detail": "Request blocked."}, status_code=403)
    try:
        response = await call_next(request)
    except Exception:  # noqa: BLE001 - last line of defence; details go to the log only
        log.exception("unhandled error on %s", request.url.path)
        response = JSONResponse({"detail": "Something went wrong on the server. Try again."}, status_code=500)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "same-origin"
    response.headers["Content-Security-Policy"] = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; frame-ancestors 'none'"
    if request.url.path.startswith("/api"):
        response.headers["Cache-Control"] = "no-store"
        log.info("%s %s %s %.0fms", request.method, request.url.path, response.status_code, (time.perf_counter() - started) * 1000)
    return response


# ---------- session ----------

class User:
    def __init__(self, row, org: int, settings: dict):
        self.id, self.name, self.role, self.branch_id, self.org = row["id"], row["name"], row["role"], row["branch_id"], org
        self.username = row["username"]
        self.can = auth.can(row["role"])
        self.settings = settings
        self.masked = self.role == "auditor" and settings.get("mask_names_for_auditors", True)

    def scope(self, alias: str = "l") -> tuple:
        """SQL filter for the loans this user may see. Field officers see only their own."""
        if self.role == "officer":
            return f"{alias}.org_id=? AND {alias}.officer_id=?", [self.org, self.id]
        return f"{alias}.org_id=?", [self.org]

    def show(self, name: str) -> str:
        return " ".join(part[0] + "•••" for part in name.split()) if self.masked else name


def get_db(request: Request):
    con = connect(sandbox.database_for(request.cookies.get(sandbox.COOKIE)))
    try:
        yield con
    finally:
        con.close()


def current(request: Request, con=Depends(get_db)) -> User:
    token = request.cookies.get(COOKIE)
    row = None
    if token:
        row = con.execute("SELECT u.*, s.org_id AS org FROM sessions s JOIN users u ON u.id=s.user_id JOIN memberships m ON m.user_id=u.id AND m.org_id=s.org_id "
                          "WHERE s.token_hash=? AND s.expires_at>? AND u.active=1", (auth.token_hash(token), auth.iso())).fetchone()
    if row is None:
        raise HTTPException(401, "Sign in to continue.")
    settings = json.loads(con.execute("SELECT settings FROM organizations WHERE id=?", (row["org"],)).fetchone()[0])
    return User(row, row["org"], settings)


def needs(permission: str):
    def check(user: User = Depends(current)) -> User:
        if permission not in user.can:
            raise HTTPException(403, f"Your role ({auth.ROLES[user.role]['label']}) cannot do this: {auth.PERMISSIONS[permission].lower()}.")
        return user
    return check


def record(con, user: User, action: str, entity: str, entity_id: Optional[str], detail: str, model: Optional[str] = None) -> None:
    con.execute("INSERT INTO audit (org_id, at, user_id, actor, action, entity, entity_id, detail, model_version) VALUES (?,?,?,?,?,?,?,?,?)",
                (user.org, auth.iso(), user.id, user.name, action, entity, entity_id, detail, model))


def start_session(con, request: Request, response: Response, user_row) -> None:
    own = None
    if sandbox.ENABLED and not sandbox.find(request.cookies.get(sandbox.COOKIE)):
        box = sandbox.create()
        con = own = connect(sandbox.database_for(box))
        set_cookie(response, sandbox.COOKIE, box)
    org = con.execute("SELECT MIN(org_id) FROM memberships WHERE user_id=?", (user_row["id"],)).fetchone()[0]
    with transaction(con):
        token = auth.open_session(con, user_row["id"], org)
        con.execute("INSERT INTO audit (org_id, at, user_id, actor, action, entity, entity_id, detail) VALUES (?,?,?,?,?,?,?,?)",
                    (org, auth.iso(), user_row["id"], user_row["name"], "user.signed_in", "user", str(user_row["id"]), "Signed in."))
    if own:
        own.close()
    set_cookie(response, COOKIE, token)


def set_cookie(response: Response, name: str, value: str) -> None:
    response.set_cookie(name, value, httponly=True, samesite="strict", max_age=auth.SESSION_HOURS * 3600,
                        secure=os.getenv("NPALERT_SECURE_COOKIES", "0") == "1", path="/")


class Login(BaseModel):
    username: str = Field(min_length=1, max_length=60)
    password: str = Field(min_length=1, max_length=200)


class DemoLogin(BaseModel):
    role: str


class OrgSwitch(BaseModel):
    org_id: int


@app.get("/api/health")
def health(con=Depends(get_db)) -> dict:
    con.execute("SELECT 1")
    return {"status": "ok", "engine": get_engine().name, "model": get_engine().version, "demo_mode": DEMO_MODE}


@app.post("/api/auth/login")
def login(body: Login, request: Request, response: Response, con=Depends(get_db)) -> dict:
    key = f"{request.client.host if request.client else ''}|{body.username.lower()}"
    tries = _attempts[key]
    while tries and tries[0] < time.time() - 300:
        tries.popleft()
    if len(tries) >= 8:
        raise HTTPException(429, "Too many attempts. Wait five minutes and try again.")
    row = con.execute("SELECT * FROM users WHERE username=? AND active=1", (body.username.lower(),)).fetchone()
    # Hash even for unknown users, so timing does not reveal which usernames exist.
    valid = auth.check_password(body.password, row["password_hash"] if row else auth.hash_password("x"))
    if row is None or not valid:
        tries.append(time.time())
        raise HTTPException(401, "That username and password do not match.")
    tries.clear()
    start_session(con, request, response, row)
    return {"ok": True}


@app.post("/api/auth/demo")
def demo_login(body: DemoLogin, request: Request, response: Response, con=Depends(get_db)) -> dict:
    if not DEMO_MODE:
        raise HTTPException(404, "Not found.")
    if body.role not in auth.ROLES:
        raise HTTPException(422, "Unknown role.")
    row = con.execute("SELECT * FROM users WHERE role=? AND active=1 ORDER BY id LIMIT 1", (body.role,)).fetchone()
    if row is None:
        raise HTTPException(409, "Nobody active has this role. An administrator can add someone.")
    start_session(con, request, response, row)
    return {"ok": True}


@app.post("/api/auth/logout")
def logout(request: Request, response: Response, con=Depends(get_db)) -> dict:
    with transaction(con):
        con.execute("DELETE FROM sessions WHERE token_hash=?", (auth.token_hash(request.cookies.get(COOKIE, "")),))
    response.delete_cookie(COOKIE, path="/")
    return {"ok": True}


@app.post("/api/auth/org")
def switch_org(body: OrgSwitch, request: Request, user: User = Depends(current), con=Depends(get_db)) -> dict:
    if not con.execute("SELECT 1 FROM memberships WHERE user_id=? AND org_id=?", (user.id, body.org_id)).fetchone():
        raise HTTPException(403, "You are not a member of that organization.")
    with transaction(con):
        con.execute("UPDATE sessions SET org_id=? WHERE token_hash=?", (body.org_id, auth.token_hash(request.cookies[COOKIE])))
    return {"ok": True}


@app.get("/api/session")
def session(user: User = Depends(current), con=Depends(get_db)) -> dict:
    orgs = [dict(r) for r in con.execute("SELECT o.id, o.name, o.city FROM organizations o JOIN memberships m ON m.org_id=o.id WHERE m.user_id=? ORDER BY o.id", (user.id,))]
    people = [dict(r) for r in con.execute("SELECT u.id, u.name, u.role, u.branch_id FROM users u JOIN memberships m ON m.user_id=u.id WHERE m.org_id=? AND u.active=1 ORDER BY u.name", (user.org,))]
    return {"user": {"id": user.id, "name": user.name, "username": user.username, "role": user.role, "role_label": auth.ROLES[user.role]["label"],
                     "home": auth.ROLES[user.role]["home"], "can": sorted(user.can), "masked": user.masked},
            "org": next(o for o in orgs if o["id"] == user.org), "orgs": orgs, "settings": user.settings, "people": people,
            "branches": [dict(r) for r in con.execute("SELECT id, name FROM branches WHERE org_id=? ORDER BY id", (user.org,))],
            "months": MONTHS, "as_of": AS_OF.isoformat(), "actions": ACTIONS, "outcomes": OUTCOMES, "stages": dict(zip(STAGES, STAGE_NAMES)), "demo_mode": DEMO_MODE, "sandbox": sandbox.ENABLED}


# ---------- portfolio ----------

@app.get("/api/portfolio")
def portfolio(user: User = Depends(needs("view")), con=Depends(get_db)) -> dict:
    where, args = user.scope()
    loans = pd.DataFrame([dict(r) for r in con.execute(f"SELECT l.*, b.name, b.occupation FROM loans l JOIN borrowers b ON b.id=l.borrower_id WHERE {where}", args)])
    if loans.empty:
        return {"loans": []}
    points: Dict[str, dict] = defaultdict(dict)
    for r in con.execute(f"SELECT p.loan_id, p.month, p.p, p.lo, p.hi, p.points FROM predictions p JOIN loans l ON l.org_id=p.org_id AND l.id=p.loan_id WHERE {where}", args):
        points[r["loan_id"]][r["month"]] = r
    past: Dict[str, dict] = defaultdict(dict)
    for r in con.execute(f"SELECT r.loan_id, r.month, r.timing, r.dpd, r.outstanding FROM repayments r JOIN loans l ON l.org_id=r.org_id AND l.id=r.loan_id WHERE {where}", args):
        past[r["loan_id"]][r["month"]] = r
    features = build_features(loans.astype({c: float for c in RAW + ["emi"]})).to_dict("records")
    out = []
    for loan, f in zip(loans.to_dict("records"), features):
        preds, history = points[loan["id"]], past[loan["id"]]
        latest = preds[MONTHS[-1]]
        reasons = [e["text"] for e in explain(f, json.loads(latest["points"])) if e["points"] > 0.5][:3] if latest["p"] is not None else ["Already more than 90 days past due."]
        clean = lambda v: None if v is None or pd.isna(v) else v  # noqa: E731
        out.append({
            "id": loan["id"], "name": user.show(loan["name"]), "job": loan["occupation"], "branch": loan["branch_id"], "officer": clean(loan["officer_id"]),
            "product": loan["product"], "principal": loan["principal"], "owed": loan["outstanding"], "emi": loan["emi"], "dpd": int(loan["dpd"]),
            "p": latest["p"], "lo": latest["lo"], "hi": latest["hi"], "stake": rupees_at_stake(loan["outstanding"], latest["p"]), "action": loan["action"],
            "reasons": reasons, "burden": clean(f["obligation_ratio"]), "source": loan["source"],
            "pHist": [preds[m]["p"] if m in preds else None for m in MONTHS[5:]],
            "timing": [history[m]["timing"] if m in history else None for m in MONTHS],
            "dpdHist": [history[m]["dpd"] if m in history else None for m in MONTHS],
            "owedHist": [history[m]["outstanding"] if m in history else None for m in MONTHS],
        })
    return {"loans": out}


def find_loan(con, user: User, loan_id: str):
    where, args = user.scope()
    row = con.execute(f"SELECT l.*, b.name, b.occupation, b.phone_last4 FROM loans l JOIN borrowers b ON b.id=l.borrower_id WHERE {where} AND l.id=?", [*args, loan_id]).fetchone()
    if row is None:
        raise HTTPException(404, "No loan with this ID in your view.")
    return row


@app.get("/api/loans/{loan_id}")
def loan_detail(loan_id: str, user: User = Depends(needs("view")), con=Depends(get_db)) -> dict:
    loan = dict(find_loan(con, user, loan_id))
    features = features_of(loan)
    history = []
    for r in con.execute("SELECT * FROM predictions WHERE org_id=? AND loan_id=? ORDER BY month", (user.org, loan_id)):
        history.append({"month": r["month"], "p": r["p"], "lo": r["lo"], "hi": r["hi"], "points": json.loads(r["points"]), "model": r["model_version"], "engine": r["engine"], "scored_at": r["scored_at"]})
    latest = history[-1]
    notes = [dict(r) for r in con.execute("SELECT n.id, n.kind, n.body, n.created_at, n.case_id, u.name AS author FROM notes n JOIN users u ON u.id=n.author_id WHERE n.org_id=? AND n.loan_id=? ORDER BY n.id DESC", (user.org, loan_id))]
    case_ids = [r["id"] for r in con.execute("SELECT id FROM cases WHERE org_id=? AND loan_id=? ORDER BY id DESC", (user.org, loan_id))]
    shown = user.show(loan["name"])
    return {
        "loan": {**{k: loan[k] for k in ("id", "occupation", "phone_last4", "product", "principal", "outstanding", "emi", "tenure", "months_on_book", "due_day", "dpd", "branch_id", "officer_id", "action", "source",
                                         "updated_at", "monthly_income", "income_change_pct", "txn_change_pct", "other_loans", "other_emi", "calls_attempted", "calls_answered", "prior_loans", "new_loan_days_ago")}, "name": shown},
        "stake": rupees_at_stake(loan["outstanding"], latest["p"]), "base": get_engine().base_rate, "features": {k: None if np.isnan(v) else v for k, v in features.items()},
        "reasons": explain(features, latest["points"]) if latest["p"] is not None else [], "history": history,
        "repayments": [dict(r) for r in con.execute("SELECT month, timing, dpd, outstanding, income, txn, answer FROM repayments WHERE org_id=? AND loan_id=? ORDER BY month", (user.org, loan_id))],
        "signals": [dict(r) for r in con.execute("SELECT id, family, rule, evidence, detected_on, status FROM signals WHERE org_id=? AND loan_id=? ORDER BY detected_on", (user.org, loan_id))],
        "notes": notes, "cases": [case_view(con, user, i) for i in case_ids],
        "drafts": {a: {lang: draft(a, lang, shown, loan_id, loan["emi"], loan["due_day"]) for lang in TEMPLATES[a]} for a in TEMPLATES},
    }


class Note(BaseModel):
    body: str = Field(min_length=1, max_length=1000)
    kind: str = Field("note", pattern="^(note|call|visit)$")


@app.post("/api/loans/{loan_id}/notes")
def add_note(loan_id: str, body: Note, user: User = Depends(needs("alert.act")), con=Depends(get_db)) -> dict:
    find_loan(con, user, loan_id)
    with transaction(con):
        con.execute("INSERT INTO notes (org_id, loan_id, author_id, kind, body, created_at) VALUES (?,?,?,?,?,?)", (user.org, loan_id, user.id, body.kind, body.body.strip(), auth.iso()))
        record(con, user, "note.added", "loan", loan_id, {"note": "Officer note added.", "call": "Call logged.", "visit": "Visit logged."}[body.kind])
    return {"ok": True}


# ---------- signals ----------

@app.get("/api/signals")
def signals(user: User = Depends(needs("view")), con=Depends(get_db)) -> dict:
    where, args = user.scope()
    rows = con.execute("SELECT s.id, s.loan_id AS loan, s.family, s.rule, s.evidence, s.detected_on, s.status, s.acted_at, u.name AS acted_by FROM signals s "
                       "JOIN loans l ON l.org_id=s.org_id AND l.id=s.loan_id JOIN predictions p ON p.org_id=s.org_id AND p.loan_id=s.loan_id AND p.month=? "
                       f"LEFT JOIN users u ON u.id=s.acted_by WHERE {where} AND p.p>=? ORDER BY s.detected_on DESC, s.id DESC", [MONTHS[-1], *args, user.settings["bands"]["emerging"] / 100])
    return {"signals": [dict(r) for r in rows]}


class Ids(BaseModel):
    ids: List[int] = Field(min_length=1, max_length=500)


@app.post("/api/signals/acknowledge")
def acknowledge(body: Ids, user: User = Depends(needs("alert.act")), con=Depends(get_db)) -> dict:
    where, args = user.scope()
    marks = ",".join("?" * len(body.ids))
    allowed = [(r["id"], r["loan_id"]) for r in con.execute(f"SELECT s.id, s.loan_id FROM signals s JOIN loans l ON l.org_id=s.org_id AND l.id=s.loan_id WHERE {where} AND s.status='new' AND s.id IN ({marks})", [*args, *body.ids])]
    with transaction(con):
        for sid, loan in allowed:
            con.execute("UPDATE signals SET status='acknowledged', acted_by=?, acted_at=? WHERE id=?", (user.id, auth.iso(), sid))
            record(con, user, "alert.acknowledged", "loan", loan, f"Alert {sid} acknowledged.")
    return {"acknowledged": len(allowed)}


# ---------- cases and interventions ----------

def case_view(con, user: User, case_id: int) -> dict:
    row = con.execute("SELECT c.*, b.name, l.branch_id, l.outstanding, p.p AS p_now FROM cases c JOIN loans l ON l.org_id=c.org_id AND l.id=c.loan_id JOIN borrowers b ON b.id=l.borrower_id "
                      "LEFT JOIN predictions p ON p.org_id=c.org_id AND p.loan_id=c.loan_id AND p.month=? WHERE c.id=? AND c.org_id=?", (MONTHS[-1], case_id, user.org)).fetchone()
    if row is None:
        raise HTTPException(404, "No case with this ID in your view.")
    c = dict(row)
    if user.role == "officer":
        find_loan(con, user, c["loan_id"])
    c["name"], c["reasons"] = user.show(c["name"]), json.loads(c["reasons"])
    c["interventions"] = [intervention_view(user, r) for r in con.execute(INTERVENTION_SQL + " WHERE i.org_id=? AND i.case_id=? ORDER BY i.id DESC", (user.org, case_id))]
    c["follow_ups"] = [dict(r) for r in con.execute("SELECT * FROM follow_ups WHERE case_id=? ORDER BY id DESC", (case_id,))]
    c["activity"] = [dict(r) for r in con.execute("SELECT at, actor, action, detail, model_version FROM audit WHERE org_id=? AND entity='case' AND entity_id=? ORDER BY at DESC, id DESC", (user.org, str(case_id)))]
    return c


INTERVENTION_SQL = ("SELECT i.*, c.loan_id, c.stage AS case_stage, c.outcome, l.branch_id, l.officer_id, b.name, u.name AS proposer, d.name AS decider FROM interventions i JOIN cases c ON c.id=i.case_id "
                    "JOIN loans l ON l.org_id=c.org_id AND l.id=c.loan_id JOIN borrowers b ON b.id=l.borrower_id JOIN users u ON u.id=i.proposed_by LEFT JOIN users d ON d.id=i.decided_by")


def intervention_view(user: User, row) -> dict:
    i = dict(row)
    if user.masked:
        i["message"] = "Hidden for this role, because it contains the borrower's name."
    i["name"] = user.show(i["name"])
    return i


@app.get("/api/cases")
def cases(user: User = Depends(needs("view")), con=Depends(get_db)) -> dict:
    where, args = user.scope()
    rows = con.execute("SELECT c.id, c.loan_id, c.stage, c.priority, c.owner_id, c.officer_id, c.due_on, c.risk_at_open, c.outstanding_at_open, c.created_at, c.closed_at, c.outcome, c.reasons, b.name, l.branch_id, l.outstanding, l.action, p.p AS p_now "
                       f"FROM cases c JOIN loans l ON l.org_id=c.org_id AND l.id=c.loan_id JOIN borrowers b ON b.id=l.borrower_id LEFT JOIN predictions p ON p.org_id=c.org_id AND p.loan_id=c.loan_id AND p.month=? WHERE {where} ORDER BY c.id DESC", [MONTHS[-1], *args])
    return {"cases": [{**dict(r), "name": user.show(r["name"]), "reasons": json.loads(r["reasons"])} for r in rows]}


@app.get("/api/cases/{case_id}")
def case_detail(case_id: int, user: User = Depends(needs("view")), con=Depends(get_db)) -> dict:
    return case_view(con, user, case_id)


class NewCase(BaseModel):
    loan_id: str = Field(max_length=24)


@app.post("/api/cases")
def open_case(body: NewCase, user: User = Depends(needs("case.create")), con=Depends(get_db)) -> dict:
    loan = dict(find_loan(con, user, body.loan_id))
    existing = con.execute("SELECT id FROM cases WHERE org_id=? AND loan_id=? AND stage!='closed'", (user.org, body.loan_id)).fetchone()
    if existing:
        return {"id": existing["id"], "created": False}
    pred = con.execute("SELECT p, points, model_version FROM predictions WHERE org_id=? AND loan_id=? AND month=?", (user.org, body.loan_id, MONTHS[-1])).fetchone()
    p = pred["p"]
    bands = user.settings["bands"]
    priority = "critical" if p is None or p * 100 >= bands["critical"] else "high" if p * 100 >= bands["high"] else "medium" if p * 100 >= bands["emerging"] else "low"
    reasons = [e["text"] for e in explain(features_of(loan), json.loads(pred["points"])) if e["points"] > 0.5][:4] if p is not None else ["Already more than 90 days past due."]
    due = (pd.Timestamp.now().normalize() + pd.Timedelta(days=int(user.settings["review_days"]))).date().isoformat()
    with transaction(con):
        cid = con.execute("INSERT INTO cases (org_id, loan_id, stage, priority, owner_id, officer_id, reasons, due_on, risk_at_open, outstanding_at_open, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
                          (user.org, body.loan_id, "under_review", priority, user.id, loan["officer_id"], json.dumps(reasons), due, p, loan["outstanding"], auth.iso())).lastrowid
        con.execute("UPDATE signals SET status='case', acted_by=?, acted_at=? WHERE org_id=? AND loan_id=?", (user.id, auth.iso(), user.org, body.loan_id))
        record(con, user, "case.opened", "case", str(cid), f"Case opened for LOAN {body.loan_id}" + (f" at {p:.0%} risk." if p is not None else "."), pred["model_version"])
    return {"id": cid, "created": True}


class CasePatch(BaseModel):
    officer_id: Optional[int] = None
    due_on: Optional[date] = None
    start_review: bool = False


def open_case_or_409(con, user: User, case_id: int) -> dict:
    c = case_view(con, user, case_id)
    if c["stage"] == "closed":
        raise HTTPException(409, "This case is closed.")
    return c


def set_stage(con, user: User, case_id: int, stage: str) -> None:
    con.execute("UPDATE cases SET stage=? WHERE id=? AND org_id=?", (stage, case_id, user.org))
    record(con, user, "case.stage", "case", str(case_id), f"Moved to {STAGE_NAMES[STAGES.index(stage)]}.")


@app.patch("/api/cases/{case_id}")
def update_case(case_id: int, body: CasePatch, user: User = Depends(current), con=Depends(get_db)) -> dict:
    c = open_case_or_409(con, user, case_id)
    if body.officer_id is not None:
        needs("case.assign")(user)
        who = con.execute("SELECT u.name FROM users u JOIN memberships m ON m.user_id=u.id WHERE u.id=? AND m.org_id=? AND u.active=1 AND u.role IN ('officer','manager','analyst')", (body.officer_id, user.org)).fetchone()
        if who is None:
            raise HTTPException(422, "Choose an active team member from this organization.")
    if body.due_on is not None or body.start_review:
        needs("case.update")(user)
    with transaction(con):
        if body.officer_id is not None and body.officer_id != c["officer_id"]:
            con.execute("UPDATE cases SET officer_id=? WHERE id=?", (body.officer_id, case_id))
            con.execute("UPDATE loans SET officer_id=? WHERE org_id=? AND id=?", (body.officer_id, user.org, c["loan_id"]))
            record(con, user, "case.assigned", "case", str(case_id), f"Assigned to {who['name']}.")
        if body.due_on is not None:
            con.execute("UPDATE cases SET due_on=? WHERE id=?", (body.due_on.isoformat(), case_id))
            record(con, user, "case.deadline", "case", str(case_id), f"Review deadline set to {body.due_on.isoformat()}.")
        if body.start_review and c["stage"] == "alert_detected":
            set_stage(con, user, case_id, "under_review")
    return case_view(con, user, case_id)


class Assign(BaseModel):
    officer_id: int


@app.post("/api/loans/{loan_id}/assign")
def assign_loan(loan_id: str, body: Assign, user: User = Depends(needs("case.assign")), con=Depends(get_db)) -> dict:
    find_loan(con, user, loan_id)
    who = con.execute("SELECT u.name FROM users u JOIN memberships m ON m.user_id=u.id WHERE u.id=? AND m.org_id=? AND u.active=1 AND u.role='officer'", (body.officer_id, user.org)).fetchone()
    if who is None:
        raise HTTPException(422, "Choose an active field officer from this organization.")
    with transaction(con):
        con.execute("UPDATE loans SET officer_id=? WHERE org_id=? AND id=?", (body.officer_id, user.org, loan_id))
        con.execute("UPDATE cases SET officer_id=? WHERE org_id=? AND loan_id=? AND stage!='closed'", (body.officer_id, user.org, loan_id))
        record(con, user, "loan.assigned", "loan", loan_id, f"Assigned to {who['name']}.")
    return {"ok": True}


class Proposal(BaseModel):
    action: str
    language: str = Field(pattern="^(en|hi|mr)$")
    message: str = Field(min_length=10, max_length=1200)


@app.post("/api/cases/{case_id}/interventions")
def propose(case_id: int, body: Proposal, user: User = Depends(needs("propose")), con=Depends(get_db)) -> dict:
    if body.action not in ACTIONS:
        raise HTTPException(422, "Unknown action.")
    c = open_case_or_409(con, user, case_id)
    if c["stage"] not in ("alert_detected", "under_review"):
        raise HTTPException(409, "This case already has a proposal or decision.")
    loan = find_loan(con, user, c["loan_id"])
    template = draft(body.action, body.language, loan["name"], loan["id"], loan["emi"], loan["due_day"])
    with transaction(con):
        iid = con.execute("INSERT INTO interventions (org_id, case_id, recommended, action, language, message, edited, status, model_version, proposed_by, proposed_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
                          (user.org, case_id, loan["action"], body.action, body.language, body.message.strip(), int(body.message.strip() != template), "proposed", get_engine().version, user.id, auth.iso())).lastrowid
        changed = "" if body.action == loan["action"] else f" (model suggested: {ACTIONS[loan['action']]})"
        record(con, user, "intervention.proposed", "case", str(case_id), ACTIONS[body.action] + changed, get_engine().version)
        set_stage(con, user, case_id, "intervention_proposed")
    return {"id": iid}


class Decision(BaseModel):
    decision: str = Field(pattern="^(approve|dismiss|escalate)$")
    note: str = Field("", max_length=500)
    message: Optional[str] = Field(None, min_length=10, max_length=1200)


@app.post("/api/interventions/{intervention_id}/decision")
def decide(intervention_id: int, body: Decision, user: User = Depends(needs("approve")), con=Depends(get_db)) -> dict:
    """The human gate. Nothing in the system reaches 'approved' any other way."""
    row = con.execute("SELECT * FROM interventions WHERE id=? AND org_id=?", (intervention_id, user.org)).fetchone()
    if row is None:
        raise HTTPException(404, "No intervention with this ID.")
    if row["status"] not in ("proposed", "escalated"):
        raise HTTPException(409, "This intervention already has a decision.")
    if row["status"] == "escalated" and user.role != "cro":
        raise HTTPException(403, "This was escalated, so only the Chief Risk Officer can decide it.")
    if body.decision == "escalate" and row["status"] == "escalated":
        raise HTTPException(409, "This is already with the Chief Risk Officer.")
    if body.decision != "approve" and not body.note.strip():
        raise HTTPException(422, "Add a short reason.")
    case_id = row["case_id"]
    with transaction(con):
        if body.message and body.message.strip() != row["message"]:
            con.execute("UPDATE interventions SET message=?, edited=1 WHERE id=?", (body.message.strip(), intervention_id))
            record(con, user, "intervention.edited", "case", str(case_id), "Message edited before approval.")
        status = {"approve": "approved", "dismiss": "dismissed", "escalate": "escalated"}[body.decision]
        if status == "escalated":
            con.execute("UPDATE interventions SET status=?, decision_note=? WHERE id=?", (status, body.note.strip(), intervention_id))
        else:
            con.execute("UPDATE interventions SET status=?, decided_by=?, decided_at=?, decision_note=? WHERE id=?", (status, user.id, auth.iso(), body.note.strip(), intervention_id))
        record(con, user, f"intervention.{status}", "case", str(case_id), ACTIONS[row["action"]] + (f" Reason: {body.note.strip()}" if body.note.strip() else ""), row["model_version"])
        if status == "approved":
            set_stage(con, user, case_id, "approved")
        elif status == "dismissed":
            set_stage(con, user, case_id, "under_review")
    return {"status": status}


class FollowUp(BaseModel):
    due_on: date
    note: str = Field(min_length=3, max_length=300)


@app.post("/api/cases/{case_id}/follow-up")
def follow_up(case_id: int, body: FollowUp, user: User = Depends(needs("case.update")), con=Depends(get_db)) -> dict:
    c = open_case_or_409(con, user, case_id)
    if c["stage"] not in ("approved", "follow_up_scheduled"):
        raise HTTPException(409, "Approve an intervention before scheduling a follow-up.")
    if body.due_on < date.today():
        raise HTTPException(422, "Choose today or a later date.")
    with transaction(con):
        con.execute("INSERT INTO follow_ups (org_id, case_id, due_on, note) VALUES (?,?,?,?)", (user.org, case_id, body.due_on.isoformat(), body.note.strip()))
        record(con, user, "case.follow_up", "case", str(case_id), f"Follow-up set for {body.due_on.isoformat()}.")
        if c["stage"] == "approved":
            set_stage(con, user, case_id, "follow_up_scheduled")
    return case_view(con, user, case_id)


class Outcome(BaseModel):
    outcome: str


@app.post("/api/cases/{case_id}/outcome")
def outcome(case_id: int, body: Outcome, user: User = Depends(needs("case.update")), con=Depends(get_db)) -> dict:
    if body.outcome not in OUTCOMES:
        raise HTTPException(422, "Choose an outcome from the list.")
    c = open_case_or_409(con, user, case_id)
    if c["stage"] != "follow_up_scheduled" and not (body.outcome == "No action needed" and c["stage"] in ("alert_detected", "under_review")):
        raise HTTPException(409, "Record an outcome after the follow-up is scheduled.")
    with transaction(con):
        con.execute("UPDATE cases SET outcome=? WHERE id=?", (body.outcome, case_id))
        con.execute("UPDATE follow_ups SET done_at=?, result=? WHERE case_id=? AND done_at IS NULL", (auth.iso(), body.outcome, case_id))
        record(con, user, "case.outcome", "case", str(case_id), body.outcome)
        set_stage(con, user, case_id, "outcome_recorded")
    return case_view(con, user, case_id)


@app.post("/api/cases/{case_id}/close")
def close_case(case_id: int, user: User = Depends(needs("case.update")), con=Depends(get_db)) -> dict:
    c = open_case_or_409(con, user, case_id)
    if c["stage"] != "outcome_recorded":
        raise HTTPException(409, "Record an outcome before closing the case.")
    with transaction(con):
        con.execute("UPDATE cases SET closed_at=? WHERE id=?", (auth.iso(), case_id))
        set_stage(con, user, case_id, "closed")
    return case_view(con, user, case_id)


@app.get("/api/interventions")
def interventions(user: User = Depends(needs("view")), con=Depends(get_db)) -> dict:
    where, args = user.scope()
    return {"interventions": [intervention_view(user, r) for r in con.execute(f"{INTERVENTION_SQL} WHERE {where} ORDER BY i.proposed_at DESC, i.id DESC", args)],
            "follow_ups": [dict(r) for r in con.execute(f"SELECT f.*, c.loan_id FROM follow_ups f JOIN cases c ON c.id=f.case_id JOIN loans l ON l.org_id=c.org_id AND l.id=c.loan_id WHERE {where} ORDER BY f.due_on", args)]}


# ---------- import ----------

class Mapping(BaseModel):
    mapping: Dict[str, Optional[str]]


def staged(con, user: User, import_id: int):
    row = con.execute("SELECT * FROM imports WHERE id=? AND org_id=?", (import_id, user.org)).fetchone()
    if row is None or row["content"] is None:
        raise HTTPException(404, "This upload has expired. Choose the file again.")
    return row, imports.read_csv(row["content"].encode("utf-8"))


@app.exception_handler(imports.ImportProblem)
async def import_problem(_: Request, exc: imports.ImportProblem) -> JSONResponse:
    return JSONResponse({"detail": str(exc)}, status_code=422)


@app.get("/api/imports")
def import_history(user: User = Depends(needs("view")), con=Depends(get_db)) -> dict:
    rows = con.execute("SELECT i.id, i.filename, i.status, i.rows_total, i.rows_ok, i.rows_bad, i.added, i.updated, i.flagged, i.created_at, i.report, u.name AS user FROM imports i JOIN users u ON u.id=i.user_id WHERE i.org_id=? AND i.status='processed' ORDER BY i.id DESC", (user.org,))
    return {"imports": [{**dict(r), "report": json.loads(r["report"]) if r["report"] else None} for r in rows]}


@app.get("/api/imports/sample.csv")
def sample_csv(_: User = Depends(needs("view"))) -> FileResponse:
    return FileResponse(DATA_DIR / "sample_dharavi_december.csv", media_type="text/csv", filename="sample_dharavi_december.csv")


@app.post("/api/imports")
async def upload(file: UploadFile = File(...), user: User = Depends(needs("import")), con=Depends(get_db)) -> dict:
    name = Path(file.filename or "upload.csv").name[:120]
    if not name.lower().endswith((".csv", ".txt")):
        raise imports.ImportProblem("Choose a CSV file. In Excel, use File, Save As, CSV.")
    df = imports.read_csv(await file.read(imports.MAX_BYTES + 1))
    with transaction(con):
        con.execute("DELETE FROM imports WHERE org_id=? AND status='staged'", (user.org,))
        iid = con.execute("INSERT INTO imports (org_id, filename, content, status, rows_total, user_id, created_at) VALUES (?,?,?,?,?,?,?)",
                          (user.org, name, df.to_csv(index=False), "staged", len(df), user.id, auth.iso())).lastrowid
    return {"id": iid, "filename": name, "rows": len(df), "columns": list(df.columns), "preview": df.head(8).to_dict("records"), "mapping": imports.guess_mapping(list(df.columns)),
            "fields": [{"field": f, "label": s[0], "required": s[1]} for f, s in imports.FIELDS.items()]}


@app.post("/api/imports/{import_id}/validate")
def validate_import(import_id: int, body: Mapping, user: User = Depends(needs("import")), con=Depends(get_db)) -> dict:
    _, df = staged(con, user, import_id)
    branches = {r["name"]: r["id"] for r in con.execute("SELECT id, name FROM branches WHERE org_id=?", (user.org,))}
    return imports.validate(df, body.mapping, branches)[1]


@app.post("/api/imports/{import_id}/process")
def process_import(import_id: int, body: Mapping, user: User = Depends(needs("import")), con=Depends(get_db)) -> dict:
    if user.settings["scoring_paused"]:
        raise HTTPException(409, "Scoring is paused, so new files cannot be processed. Resume it on the Model Monitoring page.")
    row, df = staged(con, user, import_id)
    with transaction(con):
        result = imports.process(con, user.org, df, body.mapping, row["filename"])
        r = result["report"]
        con.execute("UPDATE imports SET status='processed', content=NULL, rows_ok=?, rows_bad=?, added=?, updated=?, flagged=?, report=? WHERE id=?",
                    (r["ok"], r["bad"], result["added"], result["updated"], result["flagged"], json.dumps({"issues": r["issues"], "duplicates": r["duplicates"], "warnings": r["warnings"]}), import_id))
        record(con, user, "data.imported", "import", str(import_id), f"{row['filename']}: {r['ok']} loans imported, {r['bad']} rows skipped.")
        record(con, user, "scores.generated", "model", MONTHS[-1], f"{r['ok']} loans scored.", get_engine().version)
    return result


# ---------- model ----------

@app.get("/api/model")
def model(_: User = Depends(needs("view")), con=Depends(get_db)) -> dict:
    return {"card": get_engine().card, "engine": get_engine().name, "excluded": EXCLUDED, "versions": [dict(r) for r in con.execute("SELECT * FROM model_versions ORDER BY version")],
            "features": {k: {"label": v[0], "family": v[1], "direction": v[2]} for k, v in FEATURES.items()}}


def psi(values: np.ndarray, ref: dict) -> float:
    """Population Stability Index: how far today's values have moved from the training data."""
    v = values[~np.isnan(values)].round(6)
    if len(v) < 30:
        return float("nan")
    share = np.bincount(np.searchsorted(ref["edges"], v, side="left"), minlength=len(ref["share"])) / len(v)
    a, b = np.clip(share, 1e-4, None), np.clip(ref["share"], 1e-4, None)
    return float(((a - b) * np.log(a / b)).sum())


@app.get("/api/monitoring")
def monitoring(user: User = Depends(needs("view")), con=Depends(get_db)) -> dict:
    card = get_engine().card
    loans = pd.DataFrame([dict(r) for r in con.execute("SELECT l.*, b.occupation, p.p FROM loans l JOIN borrowers b ON b.id=l.borrower_id JOIN predictions p ON p.org_id=l.org_id AND p.loan_id=l.id AND p.month=? WHERE l.org_id=? AND l.dpd=0", (MONTHS[-1], user.org))])
    f = build_features(loans.astype({c: float for c in RAW + ["emi"]}))
    drift = [{"feature": k, "label": FEATURES[k][0], "psi": None if np.isnan(v) else round(v, 3), "missing": round(float(f[k].isna().mean()), 3)} for k, v in ((k, psi(f[k].to_numpy(), card["reference"][k])) for k in FEATURES if k != "dpd")]
    flag = loans["p"] >= user.settings["bands"]["emerging"] / 100

    def groups(col: pd.Series) -> List[dict]:
        t = pd.DataFrame({"g": col, "flag": flag, "p": loans["p"]}).groupby("g").agg(loans=("p", "size"), flagged=("flag", "mean"), average=("p", "mean")).reset_index()
        return [{"group": str(r.g), "loans": int(r.loans), "flagged": round(float(r.flagged), 3), "average": round(float(r.average), 3)} for r in t.sort_values("flagged", ascending=False).itertuples()]

    names = {r["id"]: r["name"] for r in con.execute("SELECT id, name FROM branches WHERE org_id=?", (user.org,))}
    overrides = [intervention_view(user, r) for r in con.execute(f"{INTERVENTION_SQL} WHERE i.org_id=? AND (i.action!=i.recommended OR i.status='dismissed' OR i.edited=1) ORDER BY i.proposed_at DESC", (user.org,))]
    last = con.execute("SELECT MAX(scored_at) FROM predictions WHERE org_id=?", (user.org,)).fetchone()[0]
    return {"drift": sorted(drift, key=lambda d: -(d["psi"] or 0)), "score_psi": round(psi(loans["p"].to_numpy(dtype=float), card["reference_scores"]), 3), "last_scored": last,
            "groups": {"Occupation": groups(loans["occupation"]), "Branch": groups(loans["branch_id"].map(names)), "Product": groups(loans["product"])},
            "overrides": overrides, "decisions": con.execute("SELECT COUNT(*) FROM interventions WHERE org_id=? AND status IN ('approved','dismissed')", (user.org,)).fetchone()[0]}


class Pause(BaseModel):
    paused: bool
    reason: str = Field("", max_length=300)


def save_settings(con, user: User, settings: dict) -> None:
    con.execute("UPDATE organizations SET settings=? WHERE id=?", (json.dumps(settings), user.org))


@app.post("/api/model/pause")
def pause(body: Pause, user: User = Depends(needs("model.pause")), con=Depends(get_db)) -> dict:
    if body.paused and not body.reason.strip():
        raise HTTPException(422, "Say why scoring is being paused.")
    with transaction(con):
        save_settings(con, user, {**user.settings, "scoring_paused": body.paused, "pause_reason": body.reason.strip() if body.paused else ""})
        record(con, user, "model.paused" if body.paused else "model.resumed", "model", None, body.reason.strip() or "Scoring resumed.", get_engine().version)
    return {"ok": True}


# ---------- audit, exports, settings, admin ----------

@app.get("/api/audit")
def audit_log(user: User = Depends(needs("audit")), con=Depends(get_db), q: str = Query("", max_length=100), action: str = Query("", max_length=60), actor: str = Query("", max_length=80),
              since: Optional[date] = None, until: Optional[date] = None, case: str = Query("", max_length=12), limit: int = Query(2000, ge=1, le=5000)) -> dict:
    where, args = ["org_id=?"], [user.org]
    for value, clause in ((action, "action=?"), (actor, "actor=?"), (since.isoformat() if since else "", "at>=?"), (f"{until.isoformat()}T23:59:59+00:00" if until else "", "at<=?")):
        if value:
            where.append(clause)
            args.append(value)
    if case:
        where.append("entity='case' AND entity_id=?")
        args.append(case)
    if q:
        where.append("(detail LIKE ? OR entity_id LIKE ?)")
        args += [f"%{q}%"] * 2
    rows = [dict(r) for r in con.execute(f"SELECT * FROM audit WHERE {' AND '.join(where)} ORDER BY at DESC, id DESC LIMIT ?", [*args, limit])]
    return {"events": rows, "actions": [r[0] for r in con.execute("SELECT DISTINCT action FROM audit WHERE org_id=? ORDER BY 1", (user.org,))],
            "actors": [r[0] for r in con.execute("SELECT DISTINCT actor FROM audit WHERE org_id=? ORDER BY 1", (user.org,))]}


class Export(BaseModel):
    name: str = Field(max_length=120)
    rows: int = Field(ge=0)


@app.post("/api/exports")
def log_export(body: Export, user: User = Depends(needs("export")), con=Depends(get_db)) -> dict:
    with transaction(con):
        record(con, user, "data.exported", "export", None, f"{body.name}, {body.rows} rows.")
    return {"ok": True}


class Settings(BaseModel):
    emerging: int = Field(ge=5, le=60)
    high: int = Field(ge=10, le=80)
    critical: int = Field(ge=20, le=95)
    sma0: int = Field(ge=1, le=365)
    sma1: int = Field(ge=2, le=365)
    sma2: int = Field(ge=3, le=365)
    mask_names_for_auditors: bool
    retention_months: int = Field(ge=6, le=120)
    review_days: int = Field(ge=1, le=60)


@app.put("/api/settings")
def update_settings(body: Settings, user: User = Depends(needs("settings")), con=Depends(get_db)) -> dict:
    if not body.emerging < body.high < body.critical:
        raise HTTPException(422, "Risk levels must go up: emerging, then high, then critical.")
    if not body.sma0 < body.sma1 < body.sma2:
        raise HTTPException(422, "Overdue stages must go up: SMA-0, then SMA-1, then SMA-2.")
    new = {**user.settings, "bands": {"emerging": body.emerging, "high": body.high, "critical": body.critical}, "stages": {"sma0": body.sma0, "sma1": body.sma1, "sma2": body.sma2},
           "mask_names_for_auditors": body.mask_names_for_auditors, "retention_months": body.retention_months, "review_days": body.review_days}
    with transaction(con):
        save_settings(con, user, new)
        record(con, user, "settings.changed", "settings", None, f"Risk levels {body.emerging}/{body.high}/{body.critical}%, overdue stages {body.sma0}/{body.sma1}/{body.sma2} days.")
    return new


@app.get("/api/admin")
def admin(user: User = Depends(needs("admin")), con=Depends(get_db)) -> dict:
    users = [dict(r) for r in con.execute("SELECT u.id, u.username, u.name, u.role, u.branch_id, u.active, (SELECT COUNT(*) FROM loans l WHERE l.org_id=m.org_id AND l.officer_id=u.id) AS loans FROM users u JOIN memberships m ON m.user_id=u.id WHERE m.org_id=? ORDER BY u.id", (user.org,))]
    branches = [dict(r) for r in con.execute("SELECT b.id, b.name, (SELECT COUNT(*) FROM loans l WHERE l.branch_id=b.id) AS loans FROM branches b WHERE b.org_id=? ORDER BY b.id", (user.org,))]
    return {"users": users, "branches": branches, "roles": [{"role": k, "label": v["label"], "can": sorted(v["can"])} for k, v in auth.ROLES.items()], "permissions": auth.PERMISSIONS}


class NewUser(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    username: str = Field(pattern=r"^[a-z0-9._-]{3,40}$")
    role: str
    branch_id: Optional[int] = None
    password: str = Field(min_length=10, max_length=200)


class UserPatch(BaseModel):
    role: Optional[str] = None
    branch_id: Optional[int] = None
    active: Optional[bool] = None


def check_role_and_branch(con, user: User, role: Optional[str], branch: Optional[int]) -> None:
    if role is not None and role not in auth.ROLES:
        raise HTTPException(422, "Unknown role.")
    if branch is not None and not con.execute("SELECT 1 FROM branches WHERE id=? AND org_id=?", (branch, user.org)).fetchone():
        raise HTTPException(422, "Choose a branch from this organization.")
    if role == "officer" and branch is None:
        raise HTTPException(422, "A field officer needs a branch.")


@app.post("/api/admin/users")
def add_user(body: NewUser, user: User = Depends(needs("admin")), con=Depends(get_db)) -> dict:
    check_role_and_branch(con, user, body.role, body.branch_id)
    if con.execute("SELECT 1 FROM users WHERE username=?", (body.username,)).fetchone():
        raise HTTPException(409, "That username is taken.")
    with transaction(con):
        uid = con.execute("INSERT INTO users (username, name, role, branch_id, password_hash) VALUES (?,?,?,?,?)", (body.username, body.name.strip(), body.role, body.branch_id, auth.hash_password(body.password))).lastrowid
        con.execute("INSERT INTO memberships VALUES (?,?)", (uid, user.org))
        record(con, user, "user.created", "user", str(uid), f"{body.name.strip()} added as {auth.ROLES[body.role]['label']}.")
    return {"id": uid}


@app.patch("/api/admin/users/{user_id}")
def edit_user(user_id: int, body: UserPatch, user: User = Depends(needs("admin")), con=Depends(get_db)) -> dict:
    row = con.execute("SELECT u.* FROM users u JOIN memberships m ON m.user_id=u.id WHERE u.id=? AND m.org_id=?", (user_id, user.org)).fetchone()
    if row is None:
        raise HTTPException(404, "No such user in this organization.")
    if user_id == user.id:
        raise HTTPException(409, "You cannot change your own access.")
    role, branch = body.role or row["role"], body.branch_id if body.branch_id is not None else row["branch_id"]
    check_role_and_branch(con, user, role, branch)
    active = row["active"] if body.active is None else int(body.active)
    with transaction(con):
        con.execute("UPDATE users SET role=?, branch_id=?, active=? WHERE id=?", (role, branch, active, user_id))
        if role != row["role"] or not active:
            con.execute("DELETE FROM sessions WHERE user_id=?", (user_id,))  # new access applies at once
        change = "deactivated" if row["active"] and not active else "reactivated" if active and not row["active"] else f"set to {auth.ROLES[role]['label']}"
        record(con, user, "user.changed", "user", str(user_id), f"{row['name']} {change}.")
    return {"ok": True}


class NewBranch(BaseModel):
    name: str = Field(min_length=2, max_length=60)


@app.post("/api/admin/branches")
def add_branch(body: NewBranch, user: User = Depends(needs("admin")), con=Depends(get_db)) -> dict:
    if con.execute("SELECT 1 FROM branches WHERE org_id=? AND lower(name)=lower(?)", (user.org, body.name.strip())).fetchone():
        raise HTTPException(409, "A branch with this name already exists.")
    with transaction(con):
        bid = con.execute("INSERT INTO branches (org_id, name) VALUES (?,?)", (user.org, body.name.strip())).lastrowid
        record(con, user, "branch.created", "branch", str(bid), f"{body.name.strip()} added.")
    return {"id": bid}


@app.post("/api/demo/reset")
def reset(request: Request, user: User = Depends(needs("reset")), con=Depends(get_db)) -> dict:
    """Restore the original dataset and keep the current person signed in."""
    if not DEMO_MODE:
        raise HTTPException(404, "Not found.")
    key = auth.token_hash(request.cookies[COOKIE])
    mine = tuple(con.execute("SELECT * FROM sessions WHERE token_hash=?", (key,)).fetchone())
    con.close()
    path = sandbox.database_for(request.cookies.get(sandbox.COOKIE))
    restore_seed(path)
    fresh = connect(path)
    try:
        with transaction(fresh):
            fresh.execute("INSERT INTO sessions VALUES (?,?,?,?)", mine)
            record(fresh, user, "demo.reset", "settings", None, "Demo data restored to its original state.")
    finally:
        fresh.close()
    return {"ok": True}


@app.get("/api/showcase")
def showcase(con=Depends(get_db)) -> dict:
    """The four synthetic loans from the pitch, for the public page. Nothing else is readable without signing in."""
    if not DEMO_MODE:
        raise HTTPException(404, "Not found.")
    out = []
    for loan_id in ("4217", "1093", "2760", "3318"):
        row = con.execute("SELECT l.*, b.name, b.occupation, p.p, p.points FROM loans l JOIN borrowers b ON b.id=l.borrower_id JOIN predictions p ON p.org_id=l.org_id AND p.loan_id=l.id AND p.month=? "
                          "WHERE l.org_id=1 AND l.id=? AND l.source IN ('Demo seed', 'sample_dharavi_december.csv')", (MONTHS[-1], loan_id)).fetchone()
        if row is None:
            continue
        loan = dict(row)
        out.append({"id": loan_id, "name": loan["name"], "job": loan["occupation"], "p": loan["p"], "owed": loan["outstanding"], "stake": rupees_at_stake(loan["outstanding"], loan["p"]), "action": loan["action"],
                    "reasons": explain(features_of(loan), json.loads(loan["points"])), "drafts": {lang: draft(loan["action"], lang, loan["name"], loan_id, loan["emi"], loan["due_day"]) for lang in ("en", "hi", "mr")}})
    return {"loans": out, "base": get_engine().base_rate, "actions": ACTIONS}


# ---------- web app ----------

@app.get("/{path:path}", include_in_schema=False)
def web(path: str):
    if path.startswith("api/"):
        raise HTTPException(404, "Not found.")
    target = (WEB / path).resolve()
    if path and target.is_file() and WEB.resolve() in target.parents:
        return FileResponse(target, headers={"Cache-Control": "public, max-age=31536000, immutable"} if path.startswith("assets/") else None)
    index = WEB / "index.html"
    if not index.is_file():
        raise HTTPException(503, "The web app has not been built. Run: cd frontend && npm install && npm run build")
    return FileResponse(index, headers={"Cache-Control": "no-cache"})
