import pytest
from fastapi.testclient import TestClient

from npalert import sandbox


@pytest.fixture
def boxed(monkeypatch, _app):
    monkeypatch.setattr(sandbox, "ENABLED", True)
    monkeypatch.setattr(sandbox, "MAX_BOXES", 3)

    def visitor():
        c = TestClient(_app, headers={"x-npalert": "1"})
        assert c.post("/api/auth/demo", json={"role": "cro"}).status_code == 200
        return c
    return visitor


def test_visitors_do_not_share_data(boxed):
    a, b = boxed(), boxed()
    cid = a.post("/api/cases", json={"loan_id": "4217"}).json()["id"]
    a.post("/api/model/pause", json={"paused": True, "reason": "test"})
    assert a.get(f"/api/cases/{cid}").status_code == 200
    assert b.get(f"/api/cases/{cid}").status_code == 404
    assert b.get("/api/session").json()["settings"]["scoring_paused"] is False
    assert b.post("/api/demo/reset").status_code == 200
    assert a.get(f"/api/cases/{cid}").status_code == 200  # b's reset left a alone


def test_switching_role_keeps_the_same_copy(boxed):
    a = boxed()
    cid = a.post("/api/cases", json={"loan_id": "4217"}).json()["id"]
    a.post("/api/auth/demo", json={"role": "manager"})
    assert a.get(f"/api/cases/{cid}").status_code == 200


def test_cookie_cannot_point_at_another_file(boxed, _app):
    for bad in ("../seed", "../../data/seed", "x" * 40):
        assert sandbox.find(bad) is None
        assert TestClient(_app, cookies={sandbox.COOKIE: bad}).get("/api/session").status_code == 401


def test_old_copies_are_removed(boxed):
    for _ in range(5):
        boxed()
    assert len(list(sandbox.BOXES.glob("*.db"))) <= 3
