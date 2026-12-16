"""Tests for the guided template -> WhatsApp Automation send workflow."""

import pytest

from sales_fastapi.routers import template_dispatch as dispatch


@pytest.fixture()
def fake_gateway(monkeypatch):
    """Replace the connection check with an in-memory sender; no sidecar needed."""
    calls = []

    class Gateway:
        def send_text(self, to, text, idempotency_key=None):
            calls.append({"to": to, "text": text, "key": idempotency_key})
            if str(to).endswith("0"):
                raise RuntimeError("simulated provider failure")
            return {"success": True, "messageId": f"wa-{to}"}

    monkeypatch.setattr(dispatch, "_require_connection", lambda selected: Gateway())
    return calls


def _template(
    client,
    headers,
    name="Manual WhatsApp template",
    body="Hi {{CONTACT_NAME}} from {{COMPANY_NAME}}",
):
    response = client.post(
        "/api/templates",
        headers=headers,
        json={
            "name": name,
            "channel": "whatsapp",
            "category": "Sales",
            "strategy": "cold_outreach",
            "subject": "",
            "body": body,
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


def _dispatch_payload(template, message=None, recipients=None, integration="baileys"):
    return {
        "template_id": template["id"],
        "template_name": template["name"],
        "message": message or template["body"],
        "integration": integration,
        "recipients": recipients
        if recipients is not None
        else [
            {"name": "Asha", "company": "Kalika Traders", "phone": "919876543211"},
            {"name": "Ravi", "company": "Pune Steel", "phone": "919876543210"},
        ],
    }


# --------------------------------------------------------------------------
# Part 1: manual template library
# --------------------------------------------------------------------------
def test_manual_template_create_edit_delete_and_list(client, auth_headers):
    created = _template(client, auth_headers)
    assert created["channel"] == "whatsapp"
    assert "CONTACT_NAME" in " ".join(created["variables"])
    assert "COMPANY_NAME" in " ".join(created["variables"])

    listed = client.get("/api/templates", headers=auth_headers).json()
    row = next(item for item in listed if item["id"] == created["id"])
    assert row["is_user_created"] is True
    assert row["category"] == "Sales"

    patched = client.patch(
        f"/api/templates/{created['id']}",
        headers=auth_headers,
        json={"body": "Hello {{CONTACT_NAME}} - {{PRODUCT_NAME}}"},
    )
    assert patched.status_code == 200
    assert "PRODUCT_NAME" in patched.json()["variables"]

    deleted = client.delete(f"/api/templates/{created['id']}", headers=auth_headers)
    assert deleted.status_code == 204
    assert all(
        item["id"] != created["id"]
        for item in client.get("/api/templates", headers=auth_headers).json()
    )


def test_template_validation_and_duplicate_prevention(client, auth_headers):
    assert (
        client.post("/api/templates", headers=auth_headers, json={"name": "X"}).status_code == 400
    )
    empty_name = client.post(
        "/api/templates",
        headers=auth_headers,
        json={"name": "", "channel": "whatsapp", "body": "Hi"},
    )
    assert empty_name.status_code in (400, 422)  # Pydantic rejects an empty name
    _template(client, auth_headers)
    duplicate = client.post(
        "/api/templates",
        headers=auth_headers,
        json={"name": "Manual WhatsApp template", "channel": "whatsapp", "body": "Hi"},
    )
    assert duplicate.status_code == 409
    # Same name on another channel is fine (does not create a duplicate system).
    assert (
        client.post(
            "/api/templates",
            headers=auth_headers,
            json={"name": "Manual WhatsApp template", "channel": "email", "body": "<p>Hi</p>"},
        ).status_code
        == 201
    )


def test_predefined_templates_cannot_be_deleted(client, auth_headers, db_session):
    from sales_fastapi.models import MessageTemplate

    predefined = MessageTemplate(
        user_id=0,
        name="Predefined WA",
        channel="whatsapp",
        body="Hello",
        category="Products",
        is_active=True,
    )
    db_session.add(predefined)
    db_session.commit()
    listed = client.get("/api/templates", headers=auth_headers).json()
    assert next(item for item in listed if item["id"] == predefined.id)["is_user_created"] is False
    assert client.delete(f"/api/templates/{predefined.id}", headers=auth_headers).status_code == 404
    assert (
        client.patch(
            f"/api/templates/{predefined.id}", headers=auth_headers, json={"body": "changed"}
        ).status_code
        == 404
    )
    assert any(
        item["id"] == predefined.id
        for item in client.get("/api/templates", headers=auth_headers).json()
    )


def test_email_templates_still_load_after_whatsapp_template_created(client, auth_headers):
    client.post("/api/templates/seed", headers=auth_headers)
    before = [r for r in client.get("/api/templates?channel=email", headers=auth_headers).json()]
    _template(client, auth_headers)
    after = [r for r in client.get("/api/templates?channel=email", headers=auth_headers).json()]
    assert len(after) == len(before) >= 1


# --------------------------------------------------------------------------
# Part 2/4: dispatch, statuses, variables, retry safety
# --------------------------------------------------------------------------
def test_dispatch_sends_and_records_recipient_status(client, auth_headers, fake_gateway):
    template = _template(
        client, auth_headers, body="Hi {{CONTACT_NAME}} at {{COMPANY_NAME}} - {{PHONE}}"
    )
    result = client.post(
        "/api/whatsapp/template-dispatch", headers=auth_headers, json=_dispatch_payload(template)
    )
    assert result.status_code == 200, result.text
    body = result.json()
    assert body["total"] == 2
    assert body["sent"] == 1
    assert body["failed"] == 1
    assert body["pending"] == 0
    assert body["template_name"] == template["name"]
    statuses = {row["phone"]: row["status"] for row in body["results"]}
    assert statuses["919876543211"] == "sent"
    assert statuses["919876543210"] == "failed"
    # Existing variable replacement logic applied per recipient, no leaked tokens.
    sent = next(row for row in fake_gateway if row["to"] == "919876543211")
    assert "Asha" in sent["text"] and "Kalika Traders" in sent["text"]
    assert "{{" not in sent["text"]
    assert sent["key"] == f"template-dispatch-{body['campaign_id']}-{body['results'][0]['id']}"

    fetched = client.get(
        f"/api/whatsapp/template-dispatch/{body['campaign_id']}", headers=auth_headers
    )
    assert fetched.status_code == 200
    assert fetched.json()["sent"] == 1

    from sales_fastapi.models import Campaign, CampaignMessage

    with __import__("sales_fastapi.database", fromlist=["SessionLocal"]).SessionLocal() as db:
        campaign = db.get(Campaign, body["campaign_id"])
        assert campaign is not None and campaign.channel == "whatsapp"
        assert campaign.sent_count == 1 and campaign.failed_count == 1
        messages = (
            db.query(CampaignMessage).filter(CampaignMessage.campaign_id == campaign.id).all()
        )
        assert len(messages) == 2
        assert all("{{" not in (msg.rendered_body or "") for msg in messages)


def test_retry_only_retries_failed_and_never_duplicates_sent(client, auth_headers, monkeypatch):
    calls = []

    class FlakyGateway:
        def send_text(self, to, text, idempotency_key=None):
            calls.append({"to": to, "key": idempotency_key})
            if str(to).endswith("0") and len([c for c in calls if c["to"] == to]) == 1:
                raise RuntimeError("simulated provider failure")
            return {"success": True, "messageId": f"wa-{to}"}

    monkeypatch.setattr(dispatch, "_require_connection", lambda selected: FlakyGateway())
    template = _template(client, auth_headers)
    body = client.post(
        "/api/whatsapp/template-dispatch", headers=auth_headers, json=_dispatch_payload(template)
    ).json()
    assert body["sent"] == 1 and body["failed"] == 1
    first_sent_calls = [c for c in calls if c["to"] == "919876543211"]
    assert len(first_sent_calls) == 1

    retried = client.post(
        f"/api/whatsapp/template-dispatch/{body['campaign_id']}/retry", headers=auth_headers
    )
    assert retried.status_code == 200, retried.text
    assert retried.json()["sent"] == 2 and retried.json()["failed"] == 0
    # Successful recipient was never sent again; key stays stable on retry.
    assert len([c for c in calls if c["to"] == "919876543211"]) == 1
    assert [c for c in calls if c["to"] == "919876543210"][0]["key"] == [
        c for c in calls if c["to"] == "919876543210"
    ][-1]["key"]


def test_dispatch_validates_numbers_and_requires_connection(client, auth_headers, monkeypatch):
    template = _template(client, auth_headers)
    bad = client.post(
        "/api/whatsapp/template-dispatch",
        headers=auth_headers,
        json=_dispatch_payload(template, recipients=[{"phone": "12345", "name": "Bad"}]),
    )
    assert bad.status_code == 400
    assert "country code" in bad.json()["detail"]

    assert (
        client.post(
            "/api/whatsapp/template-dispatch",
            headers=auth_headers,
            json=_dispatch_payload(template, recipients=[]),
        ).status_code
        == 400
    )

    from fastapi import HTTPException

    def offline(_selected):
        raise HTTPException(status_code=503, detail="WhatsApp Web (Baileys) is not connected")

    monkeypatch.setattr(dispatch, "_require_connection", offline)
    offline_response = client.post(
        "/api/whatsapp/template-dispatch", headers=auth_headers, json=_dispatch_payload(template)
    )
    assert offline_response.status_code == 503
    assert "not connected" in offline_response.json()["detail"]


def test_dispatch_de_duplicates_recipients_and_requires_auth(client, auth_headers, fake_gateway):
    template = _template(client, auth_headers)
    payload = _dispatch_payload(
        template,
        recipients=[
            {"phone": "+91 98765 43211", "name": "Asha"},
            {"phone": "919876543211", "name": "Asha duplicate"},
        ],
    )
    body = client.post("/api/whatsapp/template-dispatch", headers=auth_headers, json=payload).json()
    assert body["total"] == 1
    assert len(fake_gateway) == 1
    assert client.post("/api/whatsapp/template-dispatch", json=payload).status_code == 401
