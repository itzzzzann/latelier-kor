import os

os.environ.setdefault("ENVIRONMENT", "test")
os.environ.setdefault("STORAGE_BACKEND", "memory")
os.environ.setdefault("AI_API_URL", "")

import cv2  # noqa: E402
import numpy as np  # noqa: E402
import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import text  # noqa: E402

from app.db import models  # noqa: E402
from app.db.session import Base, SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.modules.catalog.seed import seed_procedures  # noqa: E402


@pytest.fixture(scope="session", autouse=True)
def _schema():
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    yield


@pytest.fixture(autouse=True)
def _clean():
    with SessionLocal() as s:
        seed_procedures(s)
    yield
    with engine.begin() as c:
        c.execute(text("TRUNCATE " + ", ".join(models.ALL_TABLES) + " CASCADE"))


@pytest.fixture
def db():
    with SessionLocal() as s:
        yield s


@pytest.fixture
def client():
    return TestClient(app)


def register(client: TestClient, email: str = "anna@example.com", password: str = "secret123",
             consent_ai: bool = True) -> dict:
    r = client.post("/api/v1/auth/register", json={"email": email, "password": password, "display_name": "Анна",
                                                   "consent_personal": True, "consent_ai": consent_ai})
    assert r.status_code == 201, r.text
    tok = r.json()["dev_token"]
    r = client.post("/api/v1/auth/verify", json={"token": tok})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture
def auth(client):
    return register(client)


PROFILE = {"hair_type": "2B", "porosity": "MEDIUM", "thickness": "MEDIUM", "scalp": "NORMAL",
           "heat_styling_per_week": 2, "base_length_cm": 32.0, "target_length_cm": 45.0}


@pytest.fixture
def with_plan(client, auth):
    assert client.put("/api/v1/profile", json=PROFILE, headers=auth).status_code == 200
    plan = client.post("/api/v1/plan/generate", headers=auth).json()
    r = client.post(f"/api/v1/plan/{plan['id']}/activate", headers=auth)
    assert r.status_code == 200, r.text
    return r.json()


def jpeg(sharp: bool = True, size: int = 900, level: int = 128) -> bytes:
    if sharp:
        rng = np.random.default_rng(1)
        img = rng.integers(level - 60, level + 60, (size, size, 3), dtype=np.uint8)
    else:
        img = np.full((size, size, 3), level, np.uint8)
    ok, buf = cv2.imencode(".jpg", img)
    return buf.tobytes()


@pytest.fixture
def admin_auth(client):
    from app.cli import create_admin
    create_admin("admin@example.com", "admin12345")
    r = client.post("/api/v1/auth/login", json={"email": "admin@example.com", "password": "admin12345"})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}
