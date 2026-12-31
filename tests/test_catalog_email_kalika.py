"""Tests for Outreach Product Catalog email sending via kalikaenterprises@gmail.com."""

from __future__ import annotations

import smtplib

from sales_fastapi.models import AuditLog, EmailConnection, JourneyEvent, User
from sales_fastapi.routers import email as email_router
from sales_fastapi.security import encrypt_secret
from sales_fastapi.services import MailSender


def test_catalog_sender_requires_and_prefers_kalika_account(
    client, auth_headers, db_session, monkeypatch
):
    # Ensure env overrides are blank so only DB connections are tested
    monkeypatch.setattr(email_router.settings, "GMAIL_ADDRESS_KALIKA2", "")
    monkeypatch.setattr(email_router.settings, "GMAIL_APP_PASSWORD_KALIKA2", "")
    monkeypatch.setattr(email_router.settings, "GMAIL_ADDRESS_KALIKA", "")
    monkeypatch.setattr(email_router.settings, "GMAIL_APP_PASSWORD_KALIKA", "")
    monkeypatch.setattr(email_router.settings, "GMAIL_ADDRESS", "")
    monkeypatch.setattr(email_router.settings, "GMAIL_APP_PASSWORD", "")

    monkeypatch.setattr(email_router, "_fetch_stretch_catalog_pdf", lambda: (b"%PDF-1.4 test", 13))

    # 1. Without kalikaenterprises@gmail.com connected, should fail with 503 (never fallback to kalisoftai)
    no_conn = client.post(
        "/api/email/send-catalog",
        headers=auth_headers,
        json={"company_name": "Test Buyer", "to": "buyer@example.com"},
    )
    assert no_conn.status_code == 503
    assert "kalikaenterprises@gmail.com" in no_conn.json()["detail"]

    # 2. Add connected kalikaenterprises@gmail.com EmailConnection
    user = db_session.query(User).filter(User.email == "tester@kalisoftai.com").first()
    db_session.add(
        EmailConnection(
            user_id=user.id,
            email_address="kalikaenterprises@gmail.com",
            imap_host="imap.gmail.com",
            imap_port=993,
            smtp_host="smtp.gmail.com",
            smtp_port=587,
            secret_encrypted=encrypt_secret("app-pw-kalika-secret"),
            is_connected=True,
        )
    )
    db_session.commit()

    captured = {}

    def fake_send(
        self,
        to,
        subject,
        body,
        from_email=None,
        *,
        html=False,
        retries=2,
        attachments=None,
        cc="",
        bcc="",
    ):
        captured["smtp_user"] = self.user
        captured["from_email"] = from_email
        captured["to"] = to
        captured["attachments"] = attachments
        captured["retries"] = retries
        return {
            "sent": True,
            "to": to,
            "from": from_email,
            "message_id": "<kalika-cat-1@gmail.com>",
        }

    monkeypatch.setattr(MailSender, "send", fake_send)

    ok = client.post(
        "/api/email/send-catalog",
        headers=auth_headers,
        json={"company_name": "Acme Packaging", "to": "buyer@acme.in"},
    )
    assert ok.status_code == 200, ok.text
    body = ok.json()
    assert body["from"] == "kalikaenterprises@gmail.com"
    assert captured["smtp_user"] == "kalikaenterprises@gmail.com"
    assert captured["from_email"] == "kalikaenterprises@gmail.com"
    assert captured["retries"] == 3
    assert captured["attachments"][0][0] == "Kalika_Enterprise_Stretch_Film_Catalog.pdf"

    # Tracking recorded in JourneyEvent and AuditLog
    je = (
        db_session.query(JourneyEvent)
        .filter(JourneyEvent.source_ref == "<kalika-cat-1@gmail.com>")
        .first()
    )
    assert je is not None
    assert "kalikaenterprises@gmail.com" in je.detail
    audit = (
        db_session.query(AuditLog)
        .filter(AuditLog.action == "email.send_stretch_film_catalog")
        .order_by(AuditLog.id.desc())
        .first()
    )
    assert audit is not None
    assert audit.detail["status"] == "sent"
    assert "sender_email" in audit.detail
    assert "recipient_email" in audit.detail


def test_mail_sender_retries_smtp_disconnect_with_ssl_fallback(monkeypatch):
    calls = []

    class FakeSMTP:
        def __init__(self, host, port, timeout=30):
            calls.append(("smtp", host, port))

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def ehlo(self):
            return (250, b"ok")

        def has_extn(self, name):
            return name.upper() == "STARTTLS"

        def starttls(self):
            raise smtplib.SMTPServerDisconnected("Connection unexpectedly closed")

    class FakeSMTPSSL:
        def __init__(self, host, port, timeout=30):
            calls.append(("smtp_ssl", host, port))

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def ehlo(self):
            return (250, b"ok")

        def login(self, user, pw):
            calls.append(("login", user))

        def send_message(self, msg):
            calls.append(("send_message", msg["From"], msg["To"]))

    monkeypatch.setattr(smtplib, "SMTP", FakeSMTP)
    monkeypatch.setattr(smtplib, "SMTP_SSL", FakeSMTPSSL)
    monkeypatch.setattr("time.sleep", lambda _s: None)

    sender = MailSender("smtp.gmail.com", 587, "kalikaenterprises@gmail.com", "pw")
    res = sender.send(
        "buyer@acme.in",
        "Catalog",
        "Hello",
        from_email="kalikaenterprises@gmail.com",
        retries=3,
        attachments=[("catalog.pdf", b"%PDF-1.4", "application/pdf")],
    )
    assert res["sent"] is True
    assert ("smtp", "smtp.gmail.com", 587) in calls
    assert ("smtp_ssl", "smtp.gmail.com", 465) in calls
    assert ("send_message", "kalikaenterprises@gmail.com", "buyer@acme.in") in calls


def test_senders_list_multiple_connected_accounts_and_default_template(
    client, auth_headers, db_session, monkeypatch
):
    user = db_session.query(User).filter(User.email == "tester@kalisoftai.com").first()
    conn1 = EmailConnection(
        user_id=user.id,
        email_address="kalikaenterprises@gmail.com",
        imap_host="imap.gmail.com",
        imap_port=993,
        smtp_host="smtp.gmail.com",
        smtp_port=587,
        secret_encrypted=encrypt_secret("pw1"),
        is_connected=True,
    )
    conn2 = EmailConnection(
        user_id=user.id,
        email_address="sales.kalikaenterprises@gmail.com",
        imap_host="imap.gmail.com",
        imap_port=993,
        smtp_host="smtp.gmail.com",
        smtp_port=587,
        secret_encrypted=encrypt_secret("pw2"),
        is_connected=True,
    )
    db_session.add_all([conn1, conn2])
    db_session.commit()

    senders_res = client.get("/api/email/senders", headers=auth_headers)
    assert senders_res.status_code == 200
    emails = [s["email_address"] for s in senders_res.json()]
    assert "kalikaenterprises@gmail.com" in emails
    assert "sales.kalikaenterprises@gmail.com" in emails

    tpl_res = client.get("/api/email/stretch-film-catalog", headers=auth_headers)
    assert tpl_res.status_code == 200
    assert (
        tpl_res.json()["default_subject"]
        == "Introduction to Kalika Enterprises | Stretch Film Manufacturer & Supplier"
    )
    assert "Our Product Highlights:" in tpl_res.json()["default_body"]

    monkeypatch.setattr(email_router, "_fetch_stretch_catalog_pdf", lambda: (b"%PDF-1.4 test", 13))
    captured = {}

    def fake_send(
        self,
        to,
        subject,
        body,
        from_email=None,
        *,
        html=False,
        retries=2,
        attachments=None,
        cc="",
        bcc="",
    ):
        captured["from_email"] = from_email
        captured["cc"] = cc
        captured["bcc"] = bcc
        return {"sent": True, "to": to, "from": from_email, "message_id": "<multi-1@gmail.com>"}

    monkeypatch.setattr(MailSender, "send", fake_send)

    send_res = client.post(
        "/api/email/send-catalog",
        headers=auth_headers,
        json={
            "company_name": "Ferrero",
            "to": "buyer@ferrero.com",
            "cc": "cc@ferrero.com",
            "bcc": "bcc@kalika.in",
            "sender_key": f"conn:{conn2.id}",
        },
    )
    assert send_res.status_code == 200, send_res.text
    assert send_res.json()["from"] == "sales.kalikaenterprises@gmail.com"
    assert captured["from_email"] == "sales.kalikaenterprises@gmail.com"
    assert captured["cc"] == "cc@ferrero.com"
    assert captured["bcc"] == "bcc@kalika.in"


def test_mail_sender_does_not_retry_permanent_auth_error(monkeypatch):
    attempts = {"count": 0}

    class FakeSMTPAuthFail:
        def __init__(self, host, port, timeout=30):
            attempts["count"] += 1

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def ehlo(self):
            return (250, b"ok")

        def has_extn(self, name):
            return True

        def starttls(self):
            return (220, b"ready")

        def login(self, user, pw):
            raise smtplib.SMTPAuthenticationError(535, b"5.7.8 Username and Password not accepted")

    monkeypatch.setattr(smtplib, "SMTP", FakeSMTPAuthFail)
    sender = MailSender("smtp.gmail.com", 587, "kalikaenterprises@gmail.com", "secret-pw")
    try:
        sender.send("buyer@acme.in", "Catalog", "Hello", retries=3)
        raise AssertionError("Expected RuntimeError")
    except RuntimeError as exc:
        assert "SMTPAuthenticationError" in str(exc)
        assert "secret-pw" not in str(exc)
    assert attempts["count"] == 1
