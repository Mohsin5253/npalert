from datetime import date, timedelta
from pathlib import Path

from fastapi.testclient import TestClient

from npalert.db import DATA_DIR

SAMPLE = DATA_DIR / "sample_dharavi_december.csv"


def load(c, content=None):
    up = c.post("/api/imports", files={"file": ("sample.csv", content or Path(SAMPLE).read_bytes(), "text/csv")})
    assert up.status_code == 200, up.text
    return up.json()


def test_sign_in_is_required(_app):
    c = TestClient(_app)
    assert c.get("/api/portfolio").status_code == 401
    assert c.post("/api/auth/demo", json={"role": "cro"}).status_code == 403  # missing anti-CSRF header


def test_password_sign_in(_app):
    c = TestClient(_app, headers={"x-npalert": "1"})
    assert c.post("/api/auth/login", json={"username": "cro", "password": "wrong"}).status_code == 401
    assert c.post("/api/auth/login", json={"username": "cro", "password": "npalert-demo"}).status_code == 200
    assert c.get("/api/session").json()["user"]["role"] == "cro"


def test_deck_loans_lead_the_queue(fresh):
    loans = [x for x in fresh.get("/api/portfolio").json()["loans"] if x["dpd"] == 0]
    top = sorted(loans, key=lambda x: -x["stake"])[:4]
    assert [(x["id"], x["p"], x["owed"], x["stake"], x["action"]) for x in top] == [
        ("4217", .71, 32_400, 23_004, "due_date"), ("1093", .58, 38_000, 22_040, "field_visit"),
        ("2760", .82, 24_500, 20_090, "smaller_emi"), ("3318", .44, 41_000, 18_040, "check_in")]


def test_asha_has_the_four_deck_signals(fresh):
    d = fresh.get("/api/loans/4217").json()
    rules = {s["rule"] for s in d["signals"]}
    assert {"EMIs paid on the last day", "New loan taken", "Business income down", "Hard to reach"} <= rules
    assert d["features"]["last_day_streak"] == 3 and d["loan"]["income_change_pct"] == -20 and d["loan"]["dpd"] == 0
    assert abs(d["base"] * 100 + sum(r["points"] for r in d["reasons"]) - 71) < 1


def test_import_checks_rows_and_updates_the_portfolio(fresh):
    before = len(fresh.get("/api/portfolio").json()["loans"])
    up = load(fresh)
    report = fresh.post(f"/api/imports/{up['id']}/validate", json={"mapping": up["mapping"]}).json()
    assert (report["rows"], report["ok"], report["bad"], report["duplicates"]) == (120, 117, 3, 1)
    r = fresh.post(f"/api/imports/{up['id']}/process", json={"mapping": up["mapping"]}).json()
    assert (r["added"], r["updated"]) == (57, 60)
    assert [s["name"] for s in r["stages"]] == ["Data validation", "Feature processing", "Risk prediction", "Explainability", "Exposure ranking", "Action queue"]
    assert r["top"][0]["loan"] == "4217" and r["top"][0]["stake"] == 23_004
    loans = fresh.get("/api/portfolio").json()["loans"]
    assert len(loans) == before + 57
    assert next(x for x in loans if x["id"] == "4217")["p"] == .71  # same score from file and from seed
    again = load(fresh)
    assert fresh.post(f"/api/imports/{again['id']}/process", json={"mapping": again["mapping"]}).json()["added"] == 0


def test_import_rejects_bad_files(fresh):
    post = lambda name, data: fresh.post("/api/imports", files={"file": (name, data, "text/csv")})  # noqa: E731
    assert post("x.pdf", b"%PDF").status_code == 422
    assert post("x.csv", b"").status_code == 422
    assert post("x.csv", b"a,b\n").status_code == 422
    up = post("x.csv", b"loan_id,borrower_name\n1,A\n").json()
    r = fresh.post(f"/api/imports/{up['id']}/process", json={"mapping": up["mapping"]})
    assert r.status_code == 422 and "Outstanding amount" in r.json()["detail"]


def test_case_runs_from_alert_to_closed_with_a_human_gate(fresh):
    cid = fresh.post("/api/cases", json={"loan_id": "4217"}).json()["id"]
    assert fresh.post("/api/cases", json={"loan_id": "4217"}).json() == {"id": cid, "created": False}
    later = (date.today() + timedelta(days=5)).isoformat()
    assert fresh.post(f"/api/cases/{cid}/follow-up", json={"due_on": later, "note": "Call"}).status_code == 409  # not approved yet
    iid = fresh.post(f"/api/cases/{cid}/interventions", json={"action": "due_date", "language": "hi", "message": "नमस्ते आशा जी, बात करें?"}).json()["id"]
    assert fresh.get(f"/api/cases/{cid}").json()["stage"] == "intervention_proposed"
    assert fresh.post(f"/api/interventions/{iid}/decision", json={"decision": "dismiss"}).status_code == 422  # reason needed
    assert fresh.post(f"/api/interventions/{iid}/decision", json={"decision": "approve"}).json()["status"] == "approved"
    assert fresh.post(f"/api/interventions/{iid}/decision", json={"decision": "approve"}).status_code == 409
    assert fresh.post(f"/api/cases/{cid}/close").status_code == 409
    fresh.post(f"/api/cases/{cid}/follow-up", json={"due_on": later, "note": "Check next EMI"})
    fresh.post(f"/api/cases/{cid}/outcome", json={"outcome": "New terms agreed"})
    done = fresh.post(f"/api/cases/{cid}/close").json()
    assert done["stage"] == "closed" and done["outcome"] == "New terms agreed"
    assert {"case.opened", "intervention.proposed", "intervention.approved", "case.follow_up", "case.outcome"} <= {a["action"] for a in done["activity"]}


def test_roles_are_enforced_on_the_server(fresh, sign_in):
    officer, auditor, analyst, manager = (sign_in(r) for r in ("officer", "auditor", "analyst", "manager"))
    mine = officer.get("/api/portfolio").json()["loans"]
    me = officer.get("/api/session").json()["user"]["id"]
    assert mine and all(x["officer"] == me for x in mine)
    other = next(x for x in fresh.get("/api/portfolio").json()["loans"] if x["officer"] != me)
    assert officer.get(f"/api/loans/{other['id']}").status_code == 404
    cid = analyst.post("/api/cases", json={"loan_id": "1093"}).json()["id"]
    iid = analyst.post(f"/api/cases/{cid}/interventions", json={"action": "field_visit", "language": "en", "message": "Hello, may I visit?"}).json()["id"]
    assert analyst.post(f"/api/interventions/{iid}/decision", json={"decision": "approve"}).status_code == 403
    assert manager.post(f"/api/interventions/{iid}/decision", json={"decision": "escalate", "note": "Large exposure"}).status_code == 200
    assert manager.post(f"/api/interventions/{iid}/decision", json={"decision": "approve"}).status_code == 403
    assert fresh.post(f"/api/interventions/{iid}/decision", json={"decision": "approve"}).status_code == 200
    assert auditor.post("/api/cases", json={"loan_id": "4217"}).status_code == 403
    assert auditor.get("/api/loans/4217").json()["loan"]["name"] == "A•••"
    assert "Asha" not in auditor.get("/api/loans/4217").text
    assert officer.get("/api/audit").status_code == 403


def test_organizations_are_isolated(fresh, sign_in):
    assert fresh.post("/api/auth/org", json={"org_id": 2}).status_code == 200
    assert fresh.get("/api/loans/4217").status_code == 404
    assert len(fresh.get("/api/portfolio").json()["loans"]) == 140
    assert sign_in("manager").post("/api/auth/org", json={"org_id": 2}).status_code == 403


def test_pausing_the_model_blocks_scoring(fresh):
    assert fresh.post("/api/model/pause", json={"paused": True}).status_code == 422
    fresh.post("/api/model/pause", json={"paused": True, "reason": "Floods in Nashik"})
    up = load(fresh)
    assert fresh.post(f"/api/imports/{up['id']}/process", json={"mapping": up["mapping"]}).status_code == 409
    fresh.post("/api/model/pause", json={"paused": False})
    assert fresh.post(f"/api/imports/{up['id']}/process", json={"mapping": up["mapping"]}).status_code == 200


def test_settings_are_validated(fresh):
    ok = dict(emerging=25, high=45, critical=75, sma0=30, sma1=60, sma2=90, mask_names_for_auditors=True, retention_months=24, review_days=7)
    assert fresh.put("/api/settings", json=ok).json()["bands"]["emerging"] == 25
    assert fresh.put("/api/settings", json={**ok, "high": 20}).status_code == 422


def test_admin_manages_users(sign_in):
    a = sign_in("admin")
    new = dict(name="Test Person", username="test.person", role="analyst", password="long-enough-1")
    uid = a.post("/api/admin/users", json=new).json()["id"]
    assert a.post("/api/admin/users", json=new).status_code == 409
    assert a.patch(f"/api/admin/users/{uid}", json={"active": False}).status_code == 200
    assert a.post("/api/admin/users", json={**new, "username": "two", "role": "officer"}).status_code == 422


def test_monitoring_model_and_audit(fresh):
    m = fresh.get("/api/monitoring").json()
    assert m["drift"] and m["groups"]["Occupation"]
    assert fresh.get("/api/model").json()["card"]["data"] == "simulated"
    assert fresh.get("/api/audit", params={"action": "demo.reset"}).json()["events"]
    assert fresh.get("/api/audit", params={"q": "' OR 1=1 --"}).json()["events"] == []


def test_reset_restores_everything(fresh):
    cid = fresh.post("/api/cases", json={"loan_id": "4217"}).json()["id"]
    assert fresh.post("/api/demo/reset").status_code == 200
    assert fresh.get(f"/api/cases/{cid}").status_code == 404
