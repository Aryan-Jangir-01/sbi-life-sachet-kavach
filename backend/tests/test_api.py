"""Pytest suite for SBI Life Sachet Kavach API."""

from __future__ import annotations

import io
from pathlib import Path

from fastapi.testclient import TestClient
from PIL import Image

from backend.app.config import FRONTEND_DIST_DIR, Settings
from backend.app.main import create_app
from backend.app.services.risk_engine import ShiftRiskEngine, calculate_dynamic_cover


def _make_test_client(
    tmp_path: Path,
    frontend_dist_dir: Path | None = None,
) -> TestClient:
    settings = Settings(
        gemini_api_key="",
        supabase_url="",
        supabase_key="",
        sqlite_path=tmp_path / "test_sachet.db",
        uploads_dir=tmp_path / "uploads",
        cors_origins=["*"],
        frontend_dist_dir=frontend_dist_dir or FRONTEND_DIST_DIR,
    )
    app = create_app(settings=settings)
    return TestClient(app)


def test_health_and_seeded_dashboard(tmp_path: Path) -> None:
    with _make_test_client(tmp_path) as client:
        for health_path in ("/api/health", "/health"):
            res = client.get(health_path)
            assert res.status_code == 200
            body = res.json()
            assert body["status"] == "ok"
            assert body["storage_mode"] == "sqlite-local"
            assert body["ml_model"] == "GradientBoostingClassifier"
            assert isinstance(body["ml_train_ms"], (int, float))
            assert 0.0 <= body["ml_train_ms"] < 150.0
            assert isinstance(body["frontend_bundled"], bool)

        dash = client.get("/api/dashboard")
        assert dash.status_code == 200
        dbody = dash.json()
        assert len(dbody["riders"]) == 1
        assert dbody["riders"][0]["id"] == "RIDER-101"
        assert dbody["riders"][0]["name"] == "Ramesh Kumar"
        assert dbody["riders"][0]["active_cover"] == 300000
        assert len(dbody["transactions"]) == 1
        assert dbody["transactions"][0]["id"] == "TXN-1001"


def test_voice_onboard_and_complete_ride_tiers(tmp_path: Path) -> None:
    with _make_test_client(tmp_path) as client:
        onboard = client.post(
            "/api/onboard-voice",
            json={
                "transcript": "Mera naam Vikram Singh hai, umar 29 saal, aur meri wife Meera ko nominee banana hai.",
                "language": "hi-IN",
            },
        )
        assert onboard.status_code == 200
        rider = onboard.json()["rider"]
        assert rider["id"].startswith("RIDER-")
        assert rider["name"] == "Vikram Singh"
        assert rider["age"] == 29
        assert rider["nominee_name"] == "Meera"
        assert rider["nominee_relation"] == "Wife"
        assert rider["active_cover"] == 200000
        assert rider["policy_status"] == "ACTIVE"

        # Normal shift: Rs 2 deduction -> Rs 3,00,000 Term Life Cover
        normal = client.post(
            "/api/complete-ride",
            json={"rider_id": rider["id"], "ride_earning": 70, "is_rain_or_night": False},
        )
        assert normal.status_code == 200
        ndata = normal.json()
        assert ndata["transaction"]["premium_deducted"] == 2.0
        assert ndata["transaction"]["cover_granted"] == 300000
        assert ndata["transaction"]["risk_level"] == "NORMAL SHIFT"
        assert ndata["rider"]["active_cover"] == 300000
        assert ndata["rider"]["total_premium_paid"] == 2.0
        assert ndata["rider"]["rides_completed"] == 1
        assert ndata["risk"]["deduction"] == 2
        assert ndata["risk"]["cover_granted"] == 300000
        assert ndata["risk"]["risk_level"] == "NORMAL SHIFT"
        assert ndata["risk"]["ml_model"] == "GradientBoostingClassifier"
        assert 0.0 <= ndata["risk"]["risk_score"] <= 1.0
        assert isinstance(ndata["risk"]["weather_condition"], str)
        assert ndata["risk"]["source"] in {"open-meteo", "weather-fallback"}

        # High-Risk Night/Rain shift: Rs 4 deduction -> Rs 6,00,000 (2X Boost)
        surge = client.post(
            "/api/complete-ride",
            json={"rider_id": rider["id"], "ride_earning": 90, "is_rain_or_night": True},
        )
        assert surge.status_code == 200
        sdata = surge.json()
        assert sdata["transaction"]["premium_deducted"] == 4.0
        assert sdata["transaction"]["cover_granted"] == 600000
        assert "HIGH RISK" in sdata["transaction"]["risk_level"]
        assert sdata["rider"]["active_cover"] == 600000
        assert sdata["rider"]["total_premium_paid"] == 6.0
        assert sdata["rider"]["total_earnings"] == 160.0
        assert sdata["rider"]["rides_completed"] == 2
        assert sdata["risk"]["deduction"] == 4
        assert sdata["risk"]["cover_granted"] == 600000
        assert sdata["risk"]["ml_model"] == "GradientBoostingClassifier"
        assert 0.7 <= sdata["risk"]["risk_score"] <= 1.0
        assert sdata["risk"]["source"] == "simulated-night-rain"


def test_verify_claim_with_and_without_certificate_and_mismatch(tmp_path: Path) -> None:
    with _make_test_client(tmp_path) as client:
        # 1. Instant verification without file upload (active ledger check)
        res_no_file = client.post("/api/verify-claim", data={"rider_id": "RIDER-101"})
        assert res_no_file.status_code == 200
        assert res_no_file.json()["claim"]["status"] == "APPROVED FOR INSTANT PAYOUT"
        assert res_no_file.json()["claim"]["payout_amount"] == 300000

        # 2. Download sample certificate for RIDER-101 and submit it
        cert_resp = client.get("/api/sample-certificate?rider_id=RIDER-101")
        assert cert_resp.status_code == 200
        assert cert_resp.headers["content-type"] == "image/png"

        res_with_cert = client.post(
            "/api/verify-claim",
            data={"rider_id": "RIDER-101"},
            files={"document": ("sample_cert.png", cert_resp.content, "image/png")},
        )
        assert res_with_cert.status_code == 200
        assert res_with_cert.json()["claim"]["status"] == "APPROVED FOR INSTANT PAYOUT"

        # 3. Onboard second rider & upload RIDER-101 cert against second rider -> flagged mismatch
        onboard2 = client.post(
            "/api/onboard-voice",
            json={"transcript": "My name is Priya Nair, age 26, nominee mother Lakshmi"},
        )
        rider2_id = onboard2.json()["rider"]["id"]
        res_mismatch = client.post(
            "/api/verify-claim",
            data={"rider_id": rider2_id},
            files={"document": ("ramesh_cert.png", cert_resp.content, "image/png")},
        )
        assert res_mismatch.status_code == 200
        assert res_mismatch.json()["claim"]["status"] == "FLAGGED FOR MANUAL REVIEW"
        assert res_mismatch.json()["claim"]["payout_amount"] == 0


def test_security_and_validation_guards(tmp_path: Path) -> None:
    with _make_test_client(tmp_path) as client:
        # Invalid rider ID rejected cleanly
        bad_id = client.post(
            "/api/complete-ride",
            json={"rider_id": "../etc/passwd", "ride_earning": 70},
        )
        assert bad_id.status_code == 400

        # Non-image file rejected on /api/verify-claim
        bad_file = client.post(
            "/api/verify-claim",
            data={"rider_id": "RIDER-101"},
            files={"document": ("bad.txt", b"not an image", "text/plain")},
        )
        assert bad_file.status_code == 400

        # Underage rider blocked
        underage = client.post(
            "/api/onboard-voice",
            json={"transcript": "Mera naam Raju hai, umar 16 saal, mother Sita nominee"},
        )
        assert underage.status_code == 422

        # Weather preview works offline or online with ML telemetry
        weather = client.get("/api/weather-preview?city=Mumbai&is_rain_or_night=true")
        assert weather.status_code == 200
        wdata = weather.json()
        assert wdata["deduction"] == 4
        assert wdata["cover_granted"] == 600000
        assert wdata["ml_model"] == "GradientBoostingClassifier"
        assert 0.7 <= wdata["risk_score"] <= 1.0

        day_weather = client.get("/api/weather-preview?city=Bengaluru&is_rain_or_night=false")
        assert day_weather.status_code == 200
        dwdata = day_weather.json()
        assert dwdata["deduction"] == 2
        assert dwdata["cover_granted"] == 300000
        assert dwdata["ml_model"] == "GradientBoostingClassifier"
        assert 0.0 <= dwdata["risk_score"] <= 1.0

        # Unknown /api/... routes must strictly return JSON 404 across GET & POST, never SPA HTML or 405
        missing = client.get("/api/missing")
        assert missing.status_code == 404
        assert missing.json()["detail"] == "API endpoint not found"

        missing_post = client.post("/api/missing", json={"hello": "world"})
        assert missing_post.status_code == 404
        assert missing_post.json()["detail"] == "API endpoint not found"

        # Unknown rider on /api/complete-ride returns 404 fast
        unknown_rider = client.post(
            "/api/complete-ride",
            json={"rider_id": "RIDER-MISSING", "ride_earning": 70, "is_rain_or_night": False},
        )
        assert unknown_rider.status_code == 404
        assert unknown_rider.json()["detail"] == "Rider not found"

        # Tiny blank 10x10 image flagged cleanly rather than crashing
        buf = io.BytesIO()
        Image.new("RGB", (10, 10), (255, 255, 255)).save(buf, format="PNG")
        tiny = client.post(
            "/api/verify-claim",
            data={"rider_id": "RIDER-101"},
            files={"document": ("tiny.png", buf.getvalue(), "image/png")},
        )
        assert tiny.status_code == 200
        assert tiny.json()["claim"]["status"] == "FLAGGED FOR MANUAL REVIEW"


def test_shift_risk_engine_determinism_and_calibration() -> None:
    engine_a = ShiftRiskEngine(random_state=42)
    engine_b = ShiftRiskEngine(random_state=42)
    assert engine_a.model_name == "GradientBoostingClassifier"
    assert engine_a.train_duration_ms < 150.0

    normal_cover = calculate_dynamic_cover(False)
    surge_cover = calculate_dynamic_cover(True)
    assert normal_cover["ml_model"] == "GradientBoostingClassifier"
    assert surge_cover["ml_model"] == "GradientBoostingClassifier"
    assert 0.0 <= normal_cover["risk_score"] <= 1.0
    assert 0.0 <= surge_cover["risk_score"] <= 1.0
    assert surge_cover["risk_score"] > normal_cover["risk_score"]

    score_a = engine_a.predict_risk(
        hour_of_day=23,
        is_late_night=True,
        precipitation_mm=18.5,
        wind_speed_kmh=34.0,
    )
    score_b = engine_b.predict_risk(
        hour_of_day=23,
        is_late_night=True,
        precipitation_mm=18.5,
        wind_speed_kmh=34.0,
    )
    assert score_a == score_b


def test_unified_frontend_spa_serving_and_guards(tmp_path: Path) -> None:
    # 1. Temp dist directory with index.html and assets/
    dist_dir = tmp_path / "dist"
    assets_dir = dist_dir / "assets"
    assets_dir.mkdir(parents=True)
    (dist_dir / "index.html").write_text(
        "<!doctype html><html><head><title>SBI Life Sachet Kavach</title></head>"
        "<body><div id='root'></div></body></html>",
        encoding="utf-8",
    )
    (assets_dir / "bundle.js").write_text("console.log('sachet-kavach');", encoding="utf-8")
    (tmp_path / "secret.txt").write_text("do-not-leak", encoding="utf-8")

    with _make_test_client(tmp_path / "run1", frontend_dist_dir=dist_dir) as client:
        health = client.get("/health")
        assert health.status_code == 200
        assert health.json()["frontend_bundled"] is True

        root = client.get("/")
        assert root.status_code == 200
        assert "text/html" in root.headers["content-type"]
        assert "SBI Life Sachet Kavach" in root.text

        spa_route = client.get("/claims/instant-payout")
        assert spa_route.status_code == 200
        assert "text/html" in spa_route.headers["content-type"]
        assert "SBI Life Sachet Kavach" in spa_route.text

        asset = client.get("/assets/bundle.js")
        assert asset.status_code == 200
        assert "sachet-kavach" in asset.text

        missing_api = client.get("/api/missing")
        assert missing_api.status_code == 404
        assert missing_api.json()["detail"] == "API endpoint not found"

        # Path traversal attempts must never read files outside dist_dir
        for bad_path in ("/%2e%2e/secret.txt", "/..%5csecret.txt", "/assets/%2e%2e/secret.txt"):
            res = client.get(bad_path)
            assert res.status_code == 404
            assert "do-not-leak" not in res.text

    # 2. Missing dist directory returns helpful JSON without crashing
    missing_dist = tmp_path / "missing_dist"
    with _make_test_client(tmp_path / "run2", frontend_dist_dir=missing_dist) as client:
        health = client.get("/api/health")
        assert health.status_code == 200
        assert health.json()["frontend_bundled"] is False

        root = client.get("/")
        assert root.status_code == 200
        assert root.json()["frontend_bundled"] is False
        assert "npm run build" in root.json()["message"]

    # 3. Verify real frontend/dist when built
    if (FRONTEND_DIST_DIR / "index.html").is_file():
        with _make_test_client(tmp_path / "run3") as client:
            real_root = client.get("/")
            assert real_root.status_code == 200
            assert "text/html" in real_root.headers["content-type"]
            assert "<div id=\"root\"></div>" in real_root.text or "Sachet Kavach" in real_root.text
