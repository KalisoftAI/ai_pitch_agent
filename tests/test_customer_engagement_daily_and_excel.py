"""Tests for Customer Engagement Desk daily activities, chronological history, and Excel upload."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from io import BytesIO

import openpyxl

from sales_fastapi.models import MarketingCompany


def _build_xlsx(headers: list[str], rows: list[list[object]]) -> bytes:
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "DailyCalling"
    ws.append(headers)
    for row in rows:
        ws.append(row)
    buf = BytesIO()
    wb.save(buf)
    return buf.getvalue()


def test_daily_activity_append_only_history_and_snapshot_ordering(client, auth_headers, db_session):
    # 1. Record 28 Dec Cold Call for ABC Packaging
    res1 = client.post(
        "/api/customer-engagement/activities",
        headers=auth_headers,
        json={
            "company_name": "ABC Packaging",
            "contact_person": "Suresh Mehta",
            "phone": "9822011223",
            "email": "suresh@abcpack.in",
            "activity_type": "Cold Call",
            "occurred_at": "2026-12-28",
            "status": "Interested",
            "requirements": "Stretch Film",
            "product_interest": "Stretch Film",
            "next_follow_up_date": "2026-12-30",
            "sales_progress": "requirements_requested",
        },
    )
    assert res1.status_code == 200, res1.text
    company_id = res1.json()["company"]["id"]

    # 2. Record 31 Dec WhatsApp Catalog Shared
    res2 = client.post(
        "/api/customer-engagement/activities",
        headers=auth_headers,
        json={
            "company_id": company_id,
            "company_name": "ABC Packaging",
            "activity_type": "WhatsApp",
            "occurred_at": "2026-12-31",
            "status": "Catalog Shared",
            "requirements": "Bulk Requirement 23 Micron",
            "next_follow_up_date": "2027-01-03",
            "sales_progress": "catalog_sent",
        },
    )
    assert res2.status_code == 200, res2.text

    # 3. Record a backdated 29 Dec note; should append to history WITHOUT overwriting 31 Dec snapshot
    res3 = client.post(
        "/api/customer-engagement/activities",
        headers=auth_headers,
        json={
            "company_id": company_id,
            "company_name": "ABC Packaging",
            "activity_type": "Follow-up Call",
            "occurred_at": "2026-12-29",
            "status": "Price Requested",
            "requirements": "23 Micron",
            "sales_progress": "rate_requested",
        },
    )
    assert res3.status_code == 200, res3.text

    hist = client.get(
        f"/api/customer-engagement/companies/{company_id}/history", headers=auth_headers
    )
    assert hist.status_code == 200, hist.text
    data = hist.json()
    assert data["total_activities"] == 3
    assert [t["activity_type"] for t in data["timeline"]] == [
        "WhatsApp",
        "Follow-up Call",
        "Cold Call",
    ]
    # Latest snapshot should remain 31 Dec catalog_sent
    assert data["company"]["sales_progress"] == "catalog_sent"
    assert data["company"]["follow_up_date"] == "2027-01-03"


def test_excel_inspect_commit_duplicate_protection_and_tiered_matching(
    client, auth_headers, db_session
):
    # Seed an existing company to test Tier 1 / Tier 2 / Tier 3 matching
    seed = client.post(
        "/api/customer-engagement/activities",
        headers=auth_headers,
        json={
            "company_name": "Omega Polymers Pvt Ltd",
            "contact_person": "Anil Joshi",
            "phone": "9811122233",
            "activity_type": "Cold Call",
            "occurred_at": "2026-12-20",
            "status": "Call Later",
        },
    )
    assert seed.status_code == 200
    existing_id = seed.json()["company"]["id"]

    xlsx_bytes = _build_xlsx(
        ["Party Name", "POC", "Mobile No", "Calling Status", "Needs", "Date", "Follow Up"],
        [
            # Tier 2: same company, different contact person
            [
                "Omega Polymers Pvt Ltd",
                "Priya Sharma",
                "9811122233",
                "Interested",
                "23 Micron Stretch Film",
                "2026-12-28",
                "2026-12-30",
            ],
            # New company
            [
                "Zenith Cartons",
                "Vikram Rao",
                "9899001122",
                "Catalog Shared",
                "Machine Grade Film",
                "2026-12-28",
                "2027-01-02",
            ],
            # Tier 3 ambiguous: different company name sharing Omega's phone
            [
                "Completely Different Name",
                "Rohan",
                "9811122233",
                "Busy",
                "Stretch Film",
                "2026-12-28",
                "",
            ],
        ],
    )

    inspect_res = client.post(
        "/api/customer-engagement/excel/inspect",
        headers=auth_headers,
        files={
            "file": (
                "daily_calls.xlsx",
                xlsx_bytes,
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
        },
    )
    assert inspect_res.status_code == 200, inspect_res.text
    insp = inspect_res.json()
    assert insp["counts"]["total_rows"] == 3
    assert insp["counts"]["same_company_new_contact"] == 1
    assert insp["counts"]["new_companies"] == 1
    assert insp["counts"]["ambiguous_matches"] == 1
    assert insp["duplicate_file"] is None

    # Commit with row 4 (index row_number=4) left unresolved -> skipped as ambiguous
    commit_res = client.post(
        "/api/customer-engagement/excel/commit",
        headers=auth_headers,
        files={
            "file": (
                "daily_calls.xlsx",
                xlsx_bytes,
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
        },
        data={
            "sheet_name": insp["selected_sheet"],
            "mapping_json": json.dumps(insp["active_mapping"]),
            "resolutions_json": json.dumps({}),
            "skip_duplicate_activities": "true",
        },
    )
    assert commit_res.status_code == 200, commit_res.text
    summary = commit_res.json()["summary"]
    assert summary["companies_created"] == 1
    assert summary["companies_matched"] == 1
    assert summary["activities_logged"] == 2
    assert summary["ambiguous_skipped"] == 1

    # Re-inspecting the same file warns about duplicate file + row duplicates
    re_inspect = client.post(
        "/api/customer-engagement/excel/inspect",
        headers=auth_headers,
        files={
            "file": (
                "daily_calls.xlsx",
                xlsx_bytes,
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
        },
    )
    assert re_inspect.status_code == 200
    re_data = re_inspect.json()
    assert re_data["duplicate_file"] is not None
    assert re_data["counts"]["duplicate_activities"] == 2

    # Re-committing skips the 2 duplicate rows instead of creating duplicate JourneyEvents
    re_commit = client.post(
        "/api/customer-engagement/excel/commit",
        headers=auth_headers,
        files={
            "file": (
                "daily_calls.xlsx",
                xlsx_bytes,
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
        },
        data={
            "sheet_name": insp["selected_sheet"],
            "mapping_json": json.dumps(insp["active_mapping"]),
            "skip_duplicate_activities": "true",
        },
    )
    assert re_commit.status_code == 200
    assert re_commit.json()["summary"]["activities_logged"] == 0
    assert re_commit.json()["summary"]["duplicates_skipped"] == 2

    # Import history endpoint reflects both runs
    hist_res = client.get("/api/customer-engagement/import-history", headers=auth_headers)
    assert hist_res.status_code == 200
    assert len(hist_res.json()["items"]) >= 2

    # Quick filter: today_followups / interested
    today = datetime.now(timezone.utc).date().isoformat()
    mc = db_session.query(MarketingCompany).filter(MarketingCompany.id == existing_id).first()
    mc.follow_up_date = today
    db_session.commit()

    qf_today = client.get(
        "/api/customer-engagement/marketing-companies?quick_filter=today_followups",
        headers=auth_headers,
    )
    assert qf_today.status_code == 200
    assert any(item["id"] == existing_id for item in qf_today.json()["items"])

    qf_interested = client.get(
        "/api/customer-engagement/marketing-companies?quick_filter=interested", headers=auth_headers
    )
    assert qf_interested.status_code == 200
    assert any(item["id"] == existing_id for item in qf_interested.json()["items"])
