from app.db.models import Notification, PushSubscription, User
from app.modules.engagement.router import sus_score
from app.modules.notifications import channels
from app.modules.notifications.service import deliver_pending

API = "/api/v1"


def test_sus_score_formula():
    assert sus_score([5, 1] * 5) == 100.0
    assert sus_score([1, 5] * 5) == 0.0
    assert sus_score([3] * 10) == 50.0


def test_sus_submit_and_admin_stats(client, auth, admin_auth):
    assert client.get(f"{API}/feedback/sus", headers=auth).json()["last_score"] is None
    r = client.post(f"{API}/feedback/sus", json={"answers": [4, 2, 5, 1, 4, 2, 5, 1, 4, 2], "comment": "Зручно"}, headers=auth)
    assert r.status_code == 201 and r.json()["score"] == 85.0
    assert client.post(f"{API}/feedback/sus", json={"answers": [9] * 10}, headers=auth).status_code == 422
    st = client.get(f"{API}/admin/sus", headers=admin_auth).json()
    assert st["n"] == 1 and st["mean"] == 85.0 and st["comments"][0]["comment"] == "Зручно"


def test_push_subscribe_and_delivery(client, auth, db, monkeypatch, tmp_path):
    monkeypatch.setattr(channels, "vapid_keys", lambda: ("pub", "priv"))
    sub = {"endpoint": "https://push.example/abc", "keys": {"p256dh": "k", "auth": "a"}}
    assert client.post(f"{API}/push/subscribe", json=sub, headers=auth).json()["devices"] == 1
    assert client.post(f"{API}/push/subscribe", json=sub, headers=auth).json()["devices"] == 1   # без дублікатів
    sent = []
    import pywebpush
    monkeypatch.setattr(pywebpush, "webpush", lambda info, data, **kw: sent.append((info["endpoint"], data)))
    user = db.query(User).one()
    db.add(Notification(user_id=user.id, account_id=user.account_id, code="N-03", channel="PUSH", title="Час процедури", body="Маска о 20:00", link="/today"))
    db.commit()
    deliver_pending(db)
    assert sent and sent[0][0] == sub["endpoint"] and "Маска" in sent[0][1]
    assert db.query(PushSubscription).count() == 1


def test_telegram_link_requires_bot(client, auth, monkeypatch):
    assert client.post(f"{API}/telegram/link", headers=auth).status_code == 409
    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", "t")
    monkeypatch.setenv("TELEGRAM_BOT_USERNAME", "latelier_bot")
    from app.core.config import get_settings
    get_settings.cache_clear()
    try:
        url = client.post(f"{API}/telegram/link", headers=auth).json()["url"]
        assert url.startswith("https://t.me/latelier_bot?start=")
    finally:
        monkeypatch.delenv("TELEGRAM_BOT_TOKEN")
        monkeypatch.delenv("TELEGRAM_BOT_USERNAME")
        get_settings.cache_clear()


def test_telegram_poll_links_chat(client, auth, db, monkeypatch):
    user = db.query(User).one()
    user.telegram_link_code = "CODE123"
    db.commit()
    calls = []

    def fake_tg(method, **p):
        calls.append((method, p))
        if method == "getUpdates":
            return {"result": [{"update_id": 7, "message": {"text": "/start CODE123", "chat": {"id": 555}}}]}
        return {"ok": True}

    monkeypatch.setattr(channels, "_tg", fake_tg)
    monkeypatch.setattr(channels, "telegram_enabled", lambda: True)
    assert channels.poll_telegram(db) == 1
    db.refresh(user)
    assert user.telegram_chat_id == "555" and "TELEGRAM" in user.notify_channels
    assert client.get(f"{API}/me", headers=auth).json()["telegram_linked"] is True
