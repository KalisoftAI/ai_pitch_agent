"""Tests for Unified Contact Directory, Excel status preservation, and Add Contact."""

from __future__ import annotations

from io import BytesIO

import openpyxl

from sales_fastapi.models import (
    ErpOrder,
    MarketingCompany,
    OutreachWhatsAppCampaign,
    OutreachWhatsAppMessage,
    TallySale,
    User,
    WhatsAppMessage,
)


def test_add_contact_phone_only_duplicate_and_marketing_link(client, auth_headers, db_session):
    # 1. Phone-only contact creation (no email required)
    res = client.post(
        "/api/contacts",
        headers=auth_headers,
        json={
            "company": "Kalika Test Packaging",
            "name": "Ravi Patil",
            "phone": "+91 98765 43210",
            "link_to_marketing": True,
            "category": "Stretch Film",
            "region": "Pune",
        },
    )
    assert res.status_code == 201, res.text
    body = res.json()
    assert body["phone"] == "+91 98765 43210"

    user = db_session.query(User).filter(User.email == "tester@kalisoftai.com").first()
    mc = (
        db_session.query(MarketingCompany)
        .filter(
            MarketingCompany.user_id == user.id, MarketingCompany.company == "Kalika Test Packaging"
        )
        .first()
    )
    assert mc is not None
    assert mc.region == "Pune"

    # 2. Duplicate phone detection
    dup = client.post(
        "/api/contacts",
        headers=auth_headers,
        json={"company": "Other Name", "phone": "9876543210"},
    )
    assert dup.status_code == 409
    assert "Duplicate contact" in dup.json()["detail"]


def test_unified_contacts_views_and_deduplication(client, auth_headers, db_session):
    user = db_session.query(User).filter(User.email == "tester@kalisoftai.com").first()
    client.post(
        "/api/contacts",
        headers=auth_headers,
        json={
            "company": "Kalika Test Packaging",
            "name": "Ravi Patil",
            "phone": "+91 98765 43210",
            "link_to_marketing": True,
        },
    )
    db_session.add(
        ErpOrder(
            order_no="ORD-UNI-1", customer="Kalika Test Packaging", status="Open", total_value=1000
        )
    )
    db_session.add(
        TallySale(
            source_file="t.xls", source_row=999, buyer="Kalika Test Packaging", voucher_no="V-1"
        )
    )
    db_session.add(
        WhatsAppMessage(user_id=user.id, phone_number="919876543210", message="Hi", status="sent")
    )
    camp = OutreachWhatsAppCampaign(user_id=user.id, name="Test WA Camp", template_id=1)
    db_session.add(camp)
    db_session.flush()
    db_session.add(
        OutreachWhatsAppMessage(
            user_id=user.id,
            campaign_id=camp.id,
            phone="919876543210",
            name="Ravi Patil",
            company="Kalika Test Packaging",
            status="sent",
        )
    )
    db_session.commit()

    stats_res = client.get("/api/contacts/unified/stats", headers=auth_headers)
    assert stats_res.status_code == 200
    stats = stats_res.json()
    assert stats["total_unique_contacts"] >= 1
    assert stats["erp_customers"] >= 1
    assert stats["tally_customers"] >= 1
    assert stats["whatsapp_contacts"] >= 1
    assert stats["active_customers"] >= 1

    # Verify overlapping sources link into one entry
    all_res = client.get(
        "/api/contacts/unified?view=all&q=Kalika+Test+Packaging", headers=auth_headers
    )
    assert all_res.status_code == 200
    items = all_res.json()["items"]
    assert len(items) == 1
    linked = set(items[0]["linked_sources"])
    assert {"directory", "marketing", "erp", "tally"}.issubset(linked)

    for view in (
        "marketing",
        "directory",
        "erp",
        "tally",
        "whatsapp",
        "imported",
        "active_customers",
        "recent",
        "pending_review",
    ):
        vr = client.get(f"/api/contacts/unified?view={view}", headers=auth_headers)
        assert vr.status_code == 200, view


def test_excel_status_preservation_and_import_preview(client, auth_headers, db_session):
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Sheet1"
    ws.append(
        ["NAME", "Contact NO.", "Email no.", "Address", "Category", "Call status", "Requirements"]
    )
    ws.append(
        [
            "Preview Co Pvt Ltd",
            "919112233445",
            "preview@co.in",
            "Chakan",
            "BOPP Tape",
            "Custom Callback Requested",
            "100 rolls",
        ]
    )
    buf = BytesIO()
    wb.save(buf)
    buf.seek(0)

    # Preview mode must NOT commit
    prev = client.post(
        "/api/marketing-companies/import",
        headers=auth_headers,
        data={"preview": "true"},
        files={
            "file": (
                "preview_test.xlsx",
                buf.getvalue(),
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
        },
    )
    assert prev.status_code == 200, prev.text
    assert prev.json()["imported"] == 1
    assert prev.json()["source"].startswith("preview:")
    user = db_session.query(User).filter(User.email == "tester@kalisoftai.com").first()
    assert (
        db_session.query(MarketingCompany)
        .filter(
            MarketingCompany.user_id == user.id, MarketingCompany.company == "Preview Co Pvt Ltd"
        )
        .first()
        is None
    )

    # Actual import preserves original raw_call_status
    imp = client.post(
        "/api/marketing-companies/import",
        headers=auth_headers,
        files={
            "file": (
                "real_test.xlsx",
                buf.getvalue(),
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
        },
    )
    assert imp.status_code == 200, imp.text
    mc = (
        db_session.query(MarketingCompany)
        .filter(
            MarketingCompany.user_id == user.id, MarketingCompany.company == "Preview Co Pvt Ltd"
        )
        .first()
    )
    assert mc is not None
    assert mc.raw_call_status == "Custom Callback Requested"
    assert mc.call_status == "custom callback requested"

    # Sorting & inline tracking preserve original raw_call_status
    sorted_res = client.get(
        "/api/customer-engagement/marketing-companies?sort=company", headers=auth_headers
    )
    assert sorted_res.status_code == 200
    assert any(
        row["raw_call_status"] == "Custom Callback Requested" for row in sorted_res.json()["items"]
    )

    upd = client.patch(
        f"/api/marketing-companies/{mc.id}",
        headers=auth_headers,
        json={
            "call_status": "Called",
            "details_sent": "Catalogue PDF",
            "quotation_status": "Sent",
            "follow_up_date": "2026-12-30",
            "sales_progress": "quote_sent",
        },
    )
    assert upd.status_code == 200, upd.text
    db_session.refresh(mc)
    assert mc.raw_call_status == "Custom Callback Requested"
    assert mc.call_status == "called"
    assert mc.details_sent == "Catalogue PDF"
    assert mc.quotation_status == "Sent"


def test_outreach_duplicate_check_sales_progress_filter_and_wa_quota(client, auth_headers):
    # Create a marketing company with raw_call_status and sales_progress=quote_sent
    created = client.post(
        "/api/marketing-companies",
        headers=auth_headers,
        json={
            "company": "Outreach Guardrail Co",
            "contact_name": "Meera",
            "phone": "+91 98220 11223",
            "email": "MEERA@OUTREACH.IN",
            "call_status": "Follow Up Needed",
            "sales_progress": "quote_sent",
        },
    )
    assert created.status_code == 201, created.text
    assert created.json()["raw_call_status"] == "Follow Up Needed"

    # Sales progress filter matches saved value
    filtered = client.get(
        "/api/marketing-companies?sales_progress=quote_sent", headers=auth_headers
    )
    assert filtered.status_code == 200
    assert any(r["company"] == "Outreach Guardrail Co" for r in filtered.json())

    # Cross-source duplicate check normalizes phone & email
    dup = client.get(
        "/api/marketing-companies/check-duplicate?phone=9822011223&email=meera@outreach.in",
        headers=auth_headers,
    )
    assert dup.status_code == 200
    assert dup.json()["duplicate"] is True
    assert any(
        "phone" in m["matched_on"] and "email" in m["matched_on"] for m in dup.json()["matches"]
    )

    # WhatsApp flow status returns dynamic daily quota (cap, sent, remaining)
    wf = client.get("/api/outreach-whatsapp/whatsapp-flow/status", headers=auth_headers)
    assert wf.status_code == 200
    quota = wf.json().get("quota", {})
    assert quota.get("cap", 0) > 0
    assert "remaining" in quota


def test_historical_nodes_import_idempotent_and_preserves_existing(
    client, auth_headers, db_session, tmp_path
):
    import json

    from sales_fastapi.historical_import import import_historical_nodes
    from sales_fastapi.models import Contact

    # Seed an existing manual contact with custom email and name
    res = client.post(
        "/api/contacts",
        headers=auth_headers,
        json={
            "company": "Mahindra Accelo Ltd",
            "name": "Existing Manual Name",
            "email": "manual@mahindra.test",
            "phone": "912224935185",
        },
    )
    assert res.status_code == 201
    existing_id = res.json()["id"]

    sample_nodes = [
        {
            "id": "contact:1",
            "kind": "contact",
            "company": "Mahindra Accelo Ltd",
            "name": "Old Name",
            "phone": "912224935185",
            "source": "sales-contacts/vcf",
        },
        {
            "id": "contact:2",
            "kind": "contact",
            "company": "Varroc Engineering",
            "name": "Vishal",
            "phone": "919800000001",
            "source": "sales-contacts/Chattrapati.xlsx",
        },
        {
            "id": "contact:3",
            "kind": "contact",
            "company": "Varroc Duplicate",
            "name": "Vishal Dup",
            "phone": "9800000001",
            "source": "sales-contacts/dup.xlsx",
        },
        {
            "id": "contact:4",
            "kind": "contact",
            "company": "",
            "name": "",
            "phone": "",
            "source": "",
        },
    ]
    nodes_file = tmp_path / "nodes.json"
    nodes_file.write_text(json.dumps(sample_nodes), encoding="utf-8")

    first = import_historical_nodes(
        db_session, nodes_path=nodes_file, edges_path=None, owner_email="tester@kalisoftai.com"
    )
    assert first["existing_contacts_preserved"] == 1
    assert first["historical_contacts_processed"] == 4
    assert first["newly_added"] == 1
    assert first["matched_merged"] == 2
    assert first["skipped_empty"] == 1
    assert first["total_contacts_in_db"] == 2

    # Existing manual contact kept its ID, email, and manual name
    kept = db_session.get(Contact, existing_id)
    assert kept.email == "manual@mahindra.test"
    assert kept.name == "Existing Manual Name"
    assert "contact:1" in (kept.tags or [])

    # Second run is 100% idempotent
    second = import_historical_nodes(
        db_session, nodes_path=nodes_file, edges_path=None, owner_email="tester@kalisoftai.com"
    )
    assert second["newly_added"] == 0
    assert second["matched_merged"] == 0
    assert second["duplicates_skipped"] == 3

    # Unified API exposes Varroc without @historical.local placeholder email
    uni = client.get("/api/contacts/unified?view=all&q=Varroc", headers=auth_headers)
    assert uni.status_code == 200
    items = uni.json()["items"]
    assert len(items) == 1
    assert items[0]["email"] == ""
    assert "historical" in items[0]["linked_sources"]


def test_stretch_film_catalog_email_mocked_gcs_and_smtp(
    client, auth_headers, db_session, monkeypatch
):
    from sales_fastapi.models import AuditLog, Contact, JourneyEvent, MarketingCompany, User
    from sales_fastapi.routers import email as email_router
    from sales_fastapi.services import MailSender

    # Seed existing marketing company so activity links without creating duplicates
    user = db_session.query(User).filter(User.email == "tester@kalisoftai.com").first()
    mc = MarketingCompany(
        user_id=user.id,
        company="Catalog Target Co",
        company_key="catalog target co",
        email="buyer@catalogtarget.in",
    )
    db_session.add(mc)
    db_session.commit()
    db_session.refresh(mc)

    info = client.get("/api/email/stretch-film-catalog", headers=auth_headers)
    assert info.status_code == 200
    assert info.json()["attachment_filename"] == "Kalika_Enterprise_Stretch_Film_Catalog.pdf"
    assert info.json()["gcs_uri"] == "gs://kalika_enterprises/docs/Kalika_enterprise_catalog.pdf"
    assert "{{company_name}}" in info.json()["default_body"]

    # Invalid email rejected
    bad = client.post(
        "/api/email/send-catalog",
        headers=auth_headers,
        json={"company_name": "Catalog Target Co", "to": "not-an-email"},
    )
    assert bad.status_code == 422

    # Mock sender credentials, GCS PDF bytes, and MailSender.send
    monkeypatch.setattr(
        email_router,
        "_resolve_catalog_sender",
        lambda db, u, sk="": ("smtp.test", 587, "sales@kalika.test", "pw"),
    )
    monkeypatch.setattr(
        email_router, "_fetch_stretch_catalog_pdf", lambda: (b"%PDF-1.4 fake catalog", 21)
    )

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
        captured["to"] = to
        captured["subject"] = subject
        captured["body"] = body
        captured["from_email"] = from_email
        captured["attachments"] = attachments
        return {"sent": True, "to": to, "from": from_email, "message_id": "<cat-msg-1@kalika.test>"}

    monkeypatch.setattr(MailSender, "send", fake_send)

    before_contacts = db_session.query(Contact).count()
    before_mcs = db_session.query(MarketingCompany).count()

    resp = client.post(
        "/api/email/send-catalog",
        headers=auth_headers,
        json={"company_name": "Catalog Target Co", "to": "buyer@catalogtarget.in"},
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["sent"] is True
    assert data["attachment_name"] == "Kalika_Enterprise_Stretch_Film_Catalog.pdf"
    assert data["message_id"] == "<cat-msg-1@kalika.test>"
    assert data["linked_marketing_company_id"] == mc.id

    # Verify body interpolation and PDF attachment
    assert "collaboration with Catalog Target Co." in captured["body"]
    assert captured["attachments"] == [
        ("Kalika_Enterprise_Stretch_Film_Catalog.pdf", b"%PDF-1.4 fake catalog", "application/pdf")
    ]

    # No duplicate contacts/companies created
    assert db_session.query(Contact).count() == before_contacts
    assert db_session.query(MarketingCompany).count() == before_mcs

    # Engagement tracking & audit log recorded
    je = (
        db_session.query(JourneyEvent)
        .filter(JourneyEvent.event == "stretch_film_catalog_sent")
        .first()
    )
    assert je is not None
    assert je.contact_id == mc.id
    assert je.source_ref == "<cat-msg-1@kalika.test>"

    al = (
        db_session.query(AuditLog)
        .filter(AuditLog.action == "email.send_stretch_film_catalog")
        .first()
    )
    assert al is not None

    # SMTP failure returns 502 and does not fake success
    def fail_send(self, *args, **kwargs):
        raise RuntimeError("SMTP connection refused")

    monkeypatch.setattr(MailSender, "send", fail_send)
    err = client.post(
        "/api/email/send-catalog",
        headers=auth_headers,
        json={"company_name": "Catalog Target Co", "to": "buyer@catalogtarget.in"},
    )
    assert err.status_code == 502
    assert "SMTP connection refused" in err.json()["detail"]
