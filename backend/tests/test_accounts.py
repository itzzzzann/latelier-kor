from datetime import datetime, timedelta, timezone

from sqlalchemy import func, select

from app.db.models import Account, AccountStatus, HairProfile
from app.modules.notifications import jobs
from tests.conftest import PROFILE, register

API = "/api/v1"


def test_register_rules(client):
    weak = {"email": "a@b.com", "password": "short", "consent_personal": True}
    assert client.post(f"{API}/auth/register", json=weak).status_code == 422          # BR-15
    no_consent = {"email": "a@b.com", "password": "secret123", "consent_personal": False}
    assert client.post(f"{API}/auth/register", json=no_consent).status_code == 422
    ok = {"email": "a@b.com", "password": "secret123", "consent_personal": True}
    assert client.post(f"{API}/auth/register", json=ok).status_code == 201
    assert client.post(f"{API}/auth/register", json=ok).status_code == 409           # e-mail унікальний


def test_login_requires_verification(client):
    client.post(f"{API}/auth/register", json={"email": "p@b.com", "password": "secret123", "consent_personal": True})
    r = client.post(f"{API}/auth/login", json={"email": "p@b.com", "password": "secret123"})
    assert r.status_code == 403


def test_full_auth_flow(client):
    h = register(client)
    me = client.get(f"{API}/me", headers=h).json()
    assert me["email"] == "anna@example.com" and me["ai_consent"] and not me["has_profile"]
    assert client.post(f"{API}/auth/login", json={"email": "anna@example.com", "password": "wrong123"}).status_code == 401
    r = client.post(f"{API}/auth/login", json={"email": "anna@example.com", "password": "secret123"})
    assert r.status_code == 200
    r = client.post(f"{API}/auth/refresh")
    assert r.status_code == 200 and r.json()["access_token"]
    assert client.get(f"{API}/me").status_code == 401


def test_delete_account_cascades(client, db):
    h = register(client)
    client.put(f"{API}/profile", json=PROFILE, headers=h)
    assert client.get(f"{API}/me/export", headers=h).json()["hair_profile"]
    assert client.delete(f"{API}/me", headers=h).status_code == 204                   # BR-13
    assert db.scalar(select(func.count()).select_from(Account)) == 0
    assert db.scalar(select(func.count()).select_from(HairProfile)) == 0


def test_purge_unverified(client, db):
    client.post(f"{API}/auth/register", json={"email": "old@b.com", "password": "secret123", "consent_personal": True})
    acc = db.scalar(select(Account))
    acc.created_at = datetime.now(timezone.utc) - timedelta(hours=25)
    db.commit()
    assert jobs.purge_unverified(db) == 1                                             # BR-16
    assert db.scalar(select(func.count()).select_from(Account).where(Account.status == AccountStatus.PENDING)) == 0
