from __future__ import annotations

import pytest
from sales_fastapi.database import SessionLocal
from sales_fastapi.models import CustomerStoryPoint, MarketingContentScript, SalesForecastRecord, User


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


def test_test_recipients_and_send_whatsapp(client, auth_headers):
    # 1. Get verified test recipients (9284238738, 7070242402, 9096114805, 9096134805)
    recipients_resp = client.get("/api/storypoints/test-recipients", headers=auth_headers)
    assert recipients_resp.status_code == 200
    data = recipients_resp.json()
    assert "recipients" in data
    phones = [r["phone"] for r in data["recipients"]]
    assert "9284238738" in phones
    assert "7070242402" in phones
    assert "9096114805" in phones
    assert "9096134805" in phones

    # 2. Test send to one number
    send_payload = {
        "phone": "9284238738",
        "recipient_name": "Amit Shinde",
        "company_name": "Jabil India",
        "tone": "expressive_humor",
    }
    send_resp = client.post("/api/storypoints/send-test-whatsapp", headers=auth_headers, json=send_payload)
    assert send_resp.status_code == 200
    send_data = send_resp.json()
    assert send_data["ok"] is True
    assert "9284238738" in send_data["phone"]
    assert "wa_me_url" in send_data
    assert send_data["anti_ban_guard"]["daily_cap"] == 49


def test_marketing_content_script_generation_and_feedback(client, auth_headers):
    # 1. Generate video script
    gen_payload = {
        "topic": "23-micron High-Tensile Stretch Film Puncture Test",
        "channel": "instagram_reel",
        "product_focus": "stretch_film",
        "target_audience": "Industrial Plant & Purchase Managers",
        "model": "deterministic_offline_slm",
    }
    gen_resp = client.post("/api/storypoints/generate-content-script", headers=auth_headers, json=gen_payload)
    assert gen_resp.status_code == 200
    script = gen_resp.json()
    assert "id" in script
    assert "hook" in script
    assert "visual_directions" in script
    assert "audio_script" in script
    script_id = script["id"]

    # 2. List content scripts
    list_resp = client.get("/api/storypoints/content-scripts", headers=auth_headers)
    assert list_resp.status_code == 200
    scripts = list_resp.json()
    assert len(scripts) >= 1

    # 3. Submit continuous learning feedback
    feedback_payload = {
        "feedback_score": 5,
        "learning_notes": "High engagement on LinkedIn and WhatsApp status shares.",
    }
    feedback_resp = client.post(
        f"/api/storypoints/content-scripts/{script_id}/feedback",
        headers=auth_headers,
        json=feedback_payload,
    )
    assert feedback_resp.status_code == 200
    assert feedback_resp.json()["updated_score"] == 5


def test_sales_forecasting_and_autonomous_run(client, auth_headers):
    # 1. Fetch forecast & readiness
    forecast_resp = client.get("/api/storypoints/sales-forecast", headers=auth_headers)
    assert forecast_resp.status_code == 200
    forecast = forecast_resp.json()
    assert "target_tonnage_mt" in forecast
    assert "forecasted_tonnage_mt" in forecast
    assert "pipeline_readiness_pct" in forecast
    assert "territory_breakdown" in forecast
    assert "high_leverage_actions" in forecast

    # 2. Run weekly autonomous forecast & GCS sync
    run_resp = client.post("/api/storypoints/run-weekly-forecast", headers=auth_headers)
    assert run_resp.status_code == 200
    run_data = run_resp.json()
    assert run_data["ok"] is True
    assert "forecast_record_id" in run_data
    assert "weekly_sales_forecast.json" in run_data["gcs_target_path"]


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
