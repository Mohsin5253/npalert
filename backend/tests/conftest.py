import os
import shutil
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
_tmp = Path(tempfile.mkdtemp())
for name in ("seed.db", "sample_dharavi_december.csv"):
    shutil.copy(ROOT / "data" / name, _tmp / name)
os.environ["NPALERT_DATA_DIR"] = str(_tmp)  # tests never touch the real demo database

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from npalert.api import app  # noqa: E402


@pytest.fixture(scope="session")
def _app():
    with TestClient(app):
        yield app


@pytest.fixture
def sign_in(_app):
    def go(role: str) -> TestClient:
        c = TestClient(_app, headers={"x-npalert": "1"})
        assert c.post("/api/auth/demo", json={"role": role}).status_code == 200
        return c
    return go


@pytest.fixture
def fresh(sign_in):
    c = sign_in("cro")
    assert c.post("/api/demo/reset").status_code == 200
    return c
