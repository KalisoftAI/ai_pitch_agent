"""Sales-activity tracking, unified import and real-data analytics tests."""

import io
from datetime import date

from openpyxl import Workbook

from sales_fastapi.database import SessionLocal
from sales_fastapi.models import JourneyEvent, MarketingCompany, SalesGoal
from sales_fastapi.routers.marketing_companies import (
    _normalise_call_status,
    _normalise_company_key,
    _normalise_phone,
    _parse_call_log,
    _parse_workbook,
    _upsert_rows,
)
from sales_fastapi.sales_activity import (
    apply_call_log,
    invalidate_summary_cache,
    record_activity,
    sales_activity_summary,
)


def _workbook_bytes() -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = "Sheet1"
    ws.append(
        ["NAME", "Contact NO.", "Email no.", "Address", "Category", "Call status", "Requirements"]
    )
    ws.append(
        [
            "Acme Films Pvt Ltd",
            "099709 83453",
            "ravi@acme.example",
            "Nashik",
            "Retail",
            "Busy now",
            "Stretch film",
        ]
    )
    # Same phone under a different company name -> phone fallback match.
    ws.append(["ACME FILMS SUPA UNIT", "9970983453", "", "", "", "invalid no", ""])
    ws.append(["Beta Packers", "91 95035 96735; 91 93258 26045", "", "", "", "not answered", ""])

    fu = wb.create_sheet("Follow_up list")
    fu.append(
        [
            "",
            "",
            "",
            "",
            "mail list-removed duplicate list",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "Call status from mail list",
        ]
    )
    fu.append(
        [
            "Gamma Traders",
            "8956303549",
            "g@gamma.example",
            "",
            "",
            "Packaging",
            "",
            "stretch film",
            "",
            "",
            "",
            "",
            "they will call in 8-10 days",
        ]
    )

    de = wb.create_sheet("dec enquiries")
    de.append(["niranjan pawar", "8698539937", "Baramati", "Stretch film rate"])

    ds = wb.create_sheet("details sent")
    ds.append([""] * 10)
    ds.append(["8", "Delta Stores", "", "8329634349", "", "", "", "details sent", "shrink"])

    s3 = wb.create_sheet("Sheet3")
    s3.append(
        ["Date", "Calls", "Call answered", "Requirements  and details sent", "Quotation sent"]
    )
    s3.append(["2026-10-21", "51 calls", 31, 10, 1])
    s3.append(["2026-10-22", 64, 46, 29, 1])

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def test_normalisation_helpers():
    assert _normalise_company_key("  Acme Films Pvt Ltd ") == "acme films"
    assert _normalise_phone("099709 83453") == ("09970983453", "9970983453")
    assert _normalise_phone("77579 37273, 96891 71073") == ("7757937273", "7757937273")
    assert _normalise_phone("#ERROR!") == ("", "")
    assert _normalise_call_status("Busy now") == "busy"
    assert _normalise_call_status("invalid no") == "invalid number"


def test_parser_covers_all_sheet_types():
    raw = _workbook_bytes()
    rows = _parse_workbook(raw)
    sheets = {r["source_sheet"] for r in rows}
    assert {"Sheet1", "Follow_up list", "dec enquiries", "details sent"} <= sheets
    assert _parse_call_log(raw) == [
        {
            "date": "2026-10-21",
            "calls": 51,
            "answered": 31,
            "requirements_sent": 10,
            "quotations_sent": 1,
            "source_row": 2,
        },
        {
            "date": "2026-10-22",
            "calls": 64,
            "answered": 46,
            "requirements_sent": 29,
            "quotations_sent": 1,
            "source_row": 3,
        },
    ]
    # main_list phone-to-contact_name bug: Sheet1 uses a separate contact column.
    assert all("contact_name" in r for r in rows)


def test_safe_upsert_phone_fallback_and_history_preservation(client, auth_headers):
    db = SessionLocal()
    try:
        rows = _parse_workbook(_workbook_bytes())
        imported, updated, skipped, duplicates, duplicate_phones = _upsert_rows(db, 1, rows)
        db.commit()
        assert imported == 5
        assert duplicate_phones >= 1
        assert skipped >= 0
        companies = db.query(MarketingCompany).all()
        assert not any(c.company_key == "acme films supa unit" for c in companies)
        assert len({c.phone_key for c in companies if c.phone_key}) == len(
            [c for c in companies if c.phone_key]
        )
        acme = next(c for c in companies if c.company_key == "acme films")
        assert acme.call_status == "busy"  # normalised, first row wins
        # Simulate manual lifecycle data, then re-import: it must survive.
        acme.funnel_stage = "decision"
        acme.sales_progress = "quote_sent"
        acme.next_action = "Manual next action"
        acme.follow_up_date = date.today().isoformat()
        acme.deal_status = "won"
        acme.deal_value = 125000.0
        db.commit()
        _upsert_rows(db, 1, rows)
        db.commit()
        db.refresh(acme)
        assert acme.funnel_stage == "decision"
        assert acme.next_action == "Manual next action"
        assert acme.deal_status == "won"
        assert acme.deal_value == 125000.0
    finally:
        db.close()
    invalidate_summary_cache()


def test_manual_add_edit_and_activity_endpoints(client, auth_headers):
    created = client.post(
        "/api/marketing-companies",
        headers=auth_headers,
        json={"company": "Zenith Pack", "phone": "98765 43210", "segment": "hot"},
    )
    assert created.status_code == 201, created.text
    body = created.json()
    assert body["phone_key"] == "76543210" or body["phone"].endswith("9876543210")
    cid = body["id"]

    duplicate = client.post(
        "/api/marketing-companies", headers=auth_headers, json={"company": "ZENITH PACK"}
    )
    assert duplicate.status_code == 409

    patched = client.patch(
        f"/api/marketing-companies/{cid}",
        headers=auth_headers,
        json={
            "company": "Zenith Pack Industries",
            "call_status": "invalid no",
            "funnel_stage": "decision",
            "sales_progress": "won",
            "deal_status": "won",
            "deal_value": 250000,
            "closing_date": date.today().isoformat(),
            "follow_up_date": date.today().isoformat(),
            "next_action": "Send invoice",
            "segment": "priority",
        },
    )
    assert patched.status_code == 200, patched.text
    patched = patched.json()
    assert patched["call_status"] == "invalid number"
    assert patched["deal_value"] == 250000
    assert patched["company_key"] == _normalise_company_key("Zenith Pack Industries")

    # Call logging with date, outcome, remarks and executive.
    call = client.post(
        "/api/sales-activity/events",
        headers=auth_headers,
        json={
            "activity_type": "call",
            "contact_id": cid,
            "event": "call_logged",
            "channel": "call",
            "outcome": "reached",
            "executive": "Vikas",
            "occurred_at": date.today().isoformat(),
            "detail": "Discussed rate",
        },
    )
    assert call.status_code == 201, call.text
    assert call.json()["outcome"] == "reached"

    timeline = client.get(f"/api/sales-activity/timeline?contact_id={cid}", headers=auth_headers)
    assert timeline.status_code == 200
    assert any(i["activity_type"] == "call" for i in timeline.json()["items"])

    done = client.post(
        f"/api/sales-activity/follow-ups/{cid}/complete", headers=auth_headers, json={}
    )
    assert done.status_code == 200 and done.json()["ok"] is True

    deals = client.post(
        f"/api/sales-activity/deals/{cid}/stage",
        headers=auth_headers,
        json={"deal_status": "won", "deal_value": 300000, "deal_remarks": "PO received"},
    )
    assert deals.status_code == 200, deals.text
    assert deals.json()["deal_value"] == 300000

    mile = client.post(
        "/api/sales-activity/milestones",
        headers=auth_headers,
        json={"title": "First order", "contact_id": cid, "executive": "Vikas"},
    )
    assert mile.status_code == 201, mile.text

    followups = client.get("/api/sales-activity/follow-ups?status=completed", headers=auth_headers)
    assert followups.status_code == 200
    assert any(i["contact_id"] == cid for i in followups.json()["items"])


def test_summary_matches_real_records(client, auth_headers):
    db = SessionLocal()
    try:
        company = MarketingCompany(
            user_id=1,
            company="Summary Co",
            company_key="summary co",
            phone="9123456789",
            phone_key="123456789",
            follow_up_date="2020-01-01",
            deal_status="won",
            deal_value=100000,
        )
        db.add(company)
        db.commit()
        cid = company.id
        for status in ("sent", "sent", "failed", "pending"):
            record_activity(
                db,
                1,
                activity_type="whatsapp",
                event="whatsapp_message",
                contact_id=cid,
                company_key="summary co",
                channel="whatsapp",
                outcome=status,
                source_ref=f"summary-test:{status}:{len(db.query(JourneyEvent).all())}",
            )
        db.add(
            SalesGoal(
                user_id=1,
                sales_person="Vikas",
                title="Monthly visits",
                metric_type="visits",
                target_value=10,
                current_value=0,
                unit="visits",
            )
        )
        db.commit()
        result = sales_activity_summary(db, 1, 30)
        assert result["totals"]["whatsapp_sent"] == 2
        assert result["totals"]["whatsapp_failed"] == 1
        assert result["totals"]["whatsapp_pending"] == 1
        assert result["totals"]["deals_won"] == 1
        assert result["totals"]["total_deal_value"] == 100000
        assert result["totals"]["follow_ups_overdue"] >= 1
        assert any(m["title"] == "Monthly visits" for m in result["milestones"])
    finally:
        db.close()

    api = client.get("/api/sales-activity/summary?days=30", headers=auth_headers)
    assert api.status_code == 200
    assert "totals" in api.json()
    # No fabricated delivery/read status when no such event exists.
    assert api.json()["totals"]["whatsapp_delivered"] == 0


def test_whatsapp_activity_mirror_is_idempotent():
    from sales_fastapi.sales_activity import track_activity_safe

    track_activity_safe(
        user_id=1,
        activity_type="whatsapp",
        event="whatsapp_message",
        channel="whatsapp",
        outcome="pending",
        source_ref="mirror-test:1",
        meta={"phone_key": "9999999999"},
        stage="interest",
    )
    track_activity_safe(
        user_id=1,
        activity_type="whatsapp",
        event="whatsapp_message",
        channel="whatsapp",
        outcome="sent",
        source_ref="mirror-test:1",
        meta={"phone_key": "9999999999"},
        stage="interest",
    )
    db = SessionLocal()
    try:
        rows = db.query(JourneyEvent).filter(JourneyEvent.source_ref == "mirror-test:1").all()
        assert len(rows) == 1
        assert rows[0].outcome == "sent"
    finally:
        db.close()


def test_call_log_and_goal_refresh(client, auth_headers):
    db = SessionLocal()
    try:
        applied = apply_call_log(db, 1, _parse_call_log(_workbook_bytes()))
        assert applied == 2
        assert apply_call_log(db, 1, _parse_call_log(_workbook_bytes())) == 0
        db.add(
            SalesGoal(
                user_id=1,
                sales_person="Vikas",
                title="Calls",
                metric_type="calls",
                target_value=200,
                current_value=0,
                unit="calls",
            )
        )
        db.commit()
        goal_id = db.query(SalesGoal).filter(SalesGoal.user_id == 1).first().id
    finally:
        db.close()

    refreshed = client.post(f"/api/visits/goals/{goal_id}/refresh", headers=auth_headers)
    assert refreshed.status_code == 200, refreshed.text
    assert refreshed.json()["current_value"] == 115  # 51 + 64 real calls from Sheet3


def test_dashboard_summary_contains_real_activity(client, auth_headers):
    resp = client.get("/api/dashboard/summary", headers=auth_headers)
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert "sales_activity" in body
    assert "totals" in body["sales_activity"]
    assert body["field_hub"]["summary"]["total_historical_visits"] == 0  # no 4,000 constant


def test_alembic_single_head():
    import subprocess
    import sys

    out = subprocess.run(
        [sys.executable, "-m", "alembic", "heads"], capture_output=True, text=True, check=True
    )
    lines = [line for line in out.stdout.strip().splitlines() if line.strip()]
    assert len(lines) == 1, lines
    assert "0019_storypoints_marketing_goals" in lines[0]
