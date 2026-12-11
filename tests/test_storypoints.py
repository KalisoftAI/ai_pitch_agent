from __future__ import annotations

import pytest
from sales_fastapi.database import SessionLocal
from sales_fastapi.models import CustomerStoryPoint, User


def test_storypoints_templates(client, auth_headers):
    resp = client.get("/api/storypoints/templates", headers=auth_headers)
    assert resp.status_code == 200
    data = resp.json()
    assert "templates" in data
    assert len(data["templates"]) >= 3
    tones = [t["tone"] for t in data["templates"]]
    assert "expressive_humor" in tones
    assert "industrial_showcase" in tones
    assert "video_reel" in tones


def test_storypoints_seed_defaults_and_list(client, auth_headers):
    # Seed default customer story points
    resp = client.post("/api/storypoints/seed-defaults", headers=auth_headers)
    assert resp.status_code == 200
    seed_data = resp.json()
    assert seed_data["ok"] is True
    assert seed_data["created"] >= 5

    # List story points
    list_resp = client.get("/api/storypoints", headers=auth_headers)
    assert list_resp.status_code == 200
    items = list_resp.json()
    assert len(items) >= 5

    # Check companies seeded
    companies = [sp["company_name"] for sp in items]
    assert any("Jabil" in c for c in companies)
    assert any("Mahindra" in c for c in companies)

    # Check assigned executives
    executives = {sp["assigned_executive"] for sp in items}
    assert "Chandrakant Gadekar" in executives
    assert "Vikas Kumbharkar" in executives


def test_storypoints_filter_by_executive_and_stage(client, auth_headers):
    # Ensure seeded
    client.post("/api/storypoints/seed-defaults", headers=auth_headers)

    resp = client.get("/api/storypoints?executive=Chandrakant", headers=auth_headers)
    assert resp.status_code == 200
    chandrakant_items = resp.json()
    assert len(chandrakant_items) > 0
    assert all("Chandrakant" in item["assigned_executive"] for item in chandrakant_items)

    resp_vikas = client.get("/api/storypoints?executive=Vikas", headers=auth_headers)
    assert resp_vikas.status_code == 200
    vikas_items = resp_vikas.json()
    assert len(vikas_items) > 0
    assert all("Vikas" in item["assigned_executive"] for item in vikas_items)


def test_storypoints_crud_cycle(client, auth_headers):
    # Create a new story point
    create_payload = {
        "company_name": "Test Industrial Corp",
        "contact_person": "Sunil Patil",
        "phone": "9822001122",
        "location": "Chakan MIDC",
        "assigned_executive": "Vikas Kumbharkar",
        "pain_points": "Pallet stretch film breaking under heavy load",
        "next_cta": "Send 29 micron high-tensile sample roll",
        "recommended_tone": "industrial_showcase",
    }
    create_resp = client.post("/api/storypoints", headers=auth_headers, json=create_payload)
    assert create_resp.status_code == 201
    created = create_resp.json()
    assert created["id"] is not None
    assert created["company_name"] == "Test Industrial Corp"
    assert "wa.me" in created["wa_me_url"]
    sp_id = created["id"]

    # Read by ID
    get_resp = client.get(f"/api/storypoints/{sp_id}", headers=auth_headers)
    assert get_resp.status_code == 200
    assert get_resp.json()["company_name"] == "Test Industrial Corp"

    # Patch update
    patch_resp = client.patch(
        f"/api/storypoints/{sp_id}",
        headers=auth_headers,
        json={"current_stage": "vendor_code_created", "status": "completed"},
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["current_stage"] == "vendor_code_created"
    assert patch_resp.json()["status"] == "completed"

    # Delete
    del_resp = client.delete(f"/api/storypoints/{sp_id}", headers=auth_headers)
    assert del_resp.status_code == 204


def test_storypoints_dynamic_synthesis(client, auth_headers):
    # Seed story points first
    client.post("/api/storypoints/seed-defaults", headers=auth_headers)
    items = client.get("/api/storypoints", headers=auth_headers).json()
    sp = items[0]

    synth_payload = {
        "storypoint_id": sp["id"],
        "tone": "expressive_humor",
        "last_context": "Met client at plant gate; they are waiting for revised quotation",
        "next_cta": "Confirm dispatch of trial sample roll tomorrow morning",
        "pain_points": "Need prompt dispatch",
        "social_video_url": "https://www.instagram.com/reel/Dgr6CLDuyyJ/?utm_source=ig_web_button_share_sheet",
        "model": "deterministic_offline_slm",
    }
    resp = client.post("/api/storypoints/synthesize-dynamic", headers=auth_headers, json=synth_payload)
    assert resp.status_code == 200
    synth_res = resp.json()
    assert "message" in synth_res
    assert "wa_me_url" in synth_res
    assert "graveyard" in synth_res["message"].lower() or "whatsapp" in synth_res["message"].lower()


def test_storypoints_gcs_sync_and_intelligence_summary(client, auth_headers):
    # Seed data
    client.post("/api/storypoints/seed-defaults", headers=auth_headers)

    # Sync to GCS
    sync_resp = client.post("/api/storypoints/sync-gcs", headers=auth_headers, json={})
    assert sync_resp.status_code == 200
    sync_data = sync_resp.json()
    assert sync_data["ok"] is True
    assert sync_data["synced_records"] >= 5
    assert "kalika_enterprises/Contacts/Sales-new" in sync_data["primary_target_path"]
    assert "sales-crm/Sales_Intelligence_Analysis" in sync_data["crm_target_path"]

    # Intelligence summary
    summary_resp = client.get("/api/storypoints/intelligence-summary", headers=auth_headers)
    assert summary_resp.status_code == 200
    summary = summary_resp.json()
    assert "total_storypoints" in summary
    assert "executives" in summary
    assert "Chandrakant Gadekar" in summary["executives"]
    assert "Vikas Kumbharkar" in summary["executives"]
