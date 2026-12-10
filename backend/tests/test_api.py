"""Pytest suite for SBI Life Sachet Kavach API."""

from __future__ import annotations

import io
import sqlite3
from datetime import datetime, timedelta, timezone
from pathlib import Path

from fastapi.testclient import TestClient
from PIL import Image, PngImagePlugin

from backend.app.config import FRONTEND_DIST_DIR, Settings, normalize_mongodb_uri
from backend.app.database import SachetKavachDB
from backend.app.main import create_app
from backend.app.services.risk_engine import ShiftRiskEngine, calculate_dynamic_cover


def _make_test_client(
    tmp_path: Path,
    frontend_dist_dir: Path | None = None,
) -> TestClient:
    settings = Settings(
        gemini_api_key="",
        mongodb_uri="",
        mongodb_db_name="sbi_sachet_kavach",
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
        # 1. Instant DEATH verification without file upload on seeded active rider -> settles policy
        res_no_file = client.post(
            "/api/verify-claim",
            data={"rider_id": "RIDER-101", "claim_type": "DEATH"},
        )
        assert res_no_file.status_code == 200
        body1 = res_no_file.json()
        assert body1["claim"]["status"] == "APPROVED FOR INSTANT PAYOUT"
        assert body1["claim"]["claim_type"] == "DEATH"
        assert body1["claim"]["beneficiary_name"] == "Sunita Devi"
        assert body1["claim"]["payout_amount"] == 300000
        assert body1["claim"]["upi_reference"].startswith("SBIL-IMPS-")
        assert body1["policy_status"] == "CLAIM_SETTLED"
        assert body1["upi_receipt"]["beneficiary_name"] == "Sunita Devi"
        assert body1["continuity_audit"]["continuity_passed"] is True

        # 2. Onboard a second rider, complete 1 ride, download DEATH sample cert, and verify
        onboard2 = client.post(
            "/api/onboard-voice",
            json={"transcript": "My name is Priya Nair, age 26, nominee mother Lakshmi"},
        )
        rider2_id = onboard2.json()["rider"]["id"]
        ride2 = client.post(
            "/api/complete-ride",
            json={"rider_id": rider2_id, "ride_earning": 75, "is_rain_or_night": False},
        )
        assert ride2.status_code == 200

        cert_r101 = client.get("/api/sample-certificate?rider_id=RIDER-101&claim_type=DEATH")
        assert cert_r101.status_code == 200
        assert cert_r101.headers["content-type"] == "image/png"

        # Submitting RIDER-101 cert against active rider2 -> flagged policyholder name mismatch
        res_mismatch = client.post(
            "/api/verify-claim",
            data={"rider_id": rider2_id, "claim_type": "DEATH"},
            files={"document": ("ramesh_cert.png", cert_r101.content, "image/png")},
        )
        assert res_mismatch.status_code == 200
        mbody = res_mismatch.json()
        assert mbody["claim"]["status"] == "FLAGGED FOR MANUAL REVIEW"
        assert mbody["claim"]["payout_amount"] == 0
        assert mbody["upi_receipt"] is None
        assert mbody["policy_status"] == "ACTIVE"
        assert mbody["continuity_audit"]["continuity_passed"] is True

        # Submitting rider2's own sample DEATH certificate -> approved & settled
        cert_r2 = client.get(f"/api/sample-certificate?rider_id={rider2_id}&claim_type=DEATH")
        assert cert_r2.status_code == 200
        res_with_cert = client.post(
            "/api/verify-claim",
            data={"rider_id": rider2_id, "claim_type": "DEATH"},
            files={"document": ("priya_cert.png", cert_r2.content, "image/png")},
        )
        assert res_with_cert.status_code == 200
        wbody = res_with_cert.json()
        assert wbody["claim"]["status"] == "APPROVED FOR INSTANT PAYOUT"
        assert wbody["claim"]["payout_amount"] == 300000
        assert wbody["claim"]["beneficiary_name"] == "Lakshmi"
        assert wbody["policy_status"] == "CLAIM_SETTLED"
        assert wbody["upi_receipt"]["upi_reference"] == wbody["claim"]["upi_reference"]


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
        assert tiny.json()["policy_status"] == "ACTIVE"
        assert tiny.json()["upi_receipt"] is None

        # Unsupported claim_type rejected with HTTP 400
        bad_type = client.post(
            "/api/verify-claim",
            data={"rider_id": "RIDER-101", "claim_type": "OTHER"},
        )
        assert bad_type.status_code == 400
        bad_sample_type = client.get("/api/sample-certificate?rider_id=RIDER-101&claim_type=OTHER")
        assert bad_sample_type.status_code == 400

        # Invalid incident_date rejected with HTTP 400
        bad_date = client.post(
            "/api/verify-claim",
            data={"rider_id": "RIDER-101", "claim_type": "DEATH", "incident_date": "not-a-date"},
        )
        assert bad_date.status_code == 400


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


def test_mongodb_repository_adapter_crud_and_atomic_ride(tmp_path: Path) -> None:
    import asyncio
    from pymongo import DESCENDING

    class FakeCursor:
        def __init__(self, docs: list[dict]) -> None:
            self._docs = [dict(d) for d in docs]

        def sort(self, key: str, direction: int) -> "FakeCursor":
            self._docs.sort(
                key=lambda item: item.get(key, ""),
                reverse=(direction == DESCENDING),
            )
            return self

        def limit(self, n: int) -> "FakeCursor":
            self._docs = self._docs[:n]
            return self

        def __iter__(self):
            return iter(self._docs)

    class FakeCollection:
        def __init__(self) -> None:
            self.docs: list[dict] = []
            self.indexes: list = []

        def create_index(self, keys, unique: bool = False) -> None:
            self.indexes.append((keys, unique))

        def count_documents(self, query: dict) -> int:
            return len(self.docs)

        def insert_one(self, doc: dict) -> None:
            stored = dict(doc)
            stored["_id"] = f"oid-{len(self.docs) + 1}"
            self.docs.append(stored)

        def _strip(self, doc: dict, projection: dict | None) -> dict:
            out = dict(doc)
            if projection and projection.get("_id") == 0:
                out.pop("_id", None)
            return out

        def find_one(self, query: dict, projection: dict | None = None) -> dict | None:
            for doc in self.docs:
                if all(doc.get(k) == v for k, v in query.items()):
                    return self._strip(doc, projection)
            return None

        def find(self, query: dict, projection: dict | None = None) -> FakeCursor:
            matched = [
                self._strip(d, projection)
                for d in self.docs
                if all(d.get(k) == v for k, v in query.items())
            ]
            return FakeCursor(matched)

        def find_one_and_update(
            self,
            query: dict,
            update: dict,
            projection: dict | None = None,
            return_document: object = None,
        ) -> dict | None:
            for doc in self.docs:
                if all(doc.get(k) == v for k, v in query.items()):
                    for k, delta in (update.get("$inc") or {}).items():
                        doc[k] = doc.get(k, 0) + delta
                    for k, val in (update.get("$set") or {}).items():
                        doc[k] = val
                    return self._strip(doc, projection)
            return None

    fake_mongo = {
        "riders": FakeCollection(),
        "micro_transactions": FakeCollection(),
        "claims": FakeCollection(),
    }
    settings = Settings(
        gemini_api_key="",
        mongodb_uri="",
        mongodb_db_name="sbi_sachet_kavach",
        supabase_url="",
        supabase_key="",
        sqlite_path=tmp_path / "unused.db",
        uploads_dir=tmp_path / "uploads",
        cors_origins=["*"],
    )
    db = SachetKavachDB(settings=settings, mongo_db=fake_mongo)
    assert db.storage_mode == "mongodb"

    async def _run() -> None:
        await db.init_db()
        seed = await db.get_rider("RIDER-101")
        assert seed is not None and seed["name"] == "Ramesh Kumar"

        created = await db.insert_rider(
            {
                "id": "RIDER-901",
                "name": "Aarav Patel",
                "age": 24,
                "nominee_name": "Kiran Patel",
                "nominee_relation": "Mother",
                "total_earnings": 0.0,
                "total_premium_paid": 0.0,
                "active_cover": 200000,
                "policy_status": "ACTIVE",
                "rides_completed": 0,
            }
        )
        assert created["id"] == "RIDER-901"

        ride_res = await db.complete_ride_atomic(
            rider_id="RIDER-901",
            ride_earning=85.0,
            deduction=4.0,
            risk_level="HIGH RISK (Night/Rain 2X Boost)",
            cover_granted=600000,
            txn_id="TXN-901",
        )
        assert ride_res is not None
        updated_rider, txn = ride_res
        assert updated_rider["active_cover"] == 600000
        assert updated_rider["total_premium_paid"] == 4.0
        assert updated_rider["rides_completed"] == 1
        assert txn["id"] == "TXN-901"

        claim = await db.insert_claim(
            {
                "id": "CLM-901",
                "rider_id": "RIDER-901",
                "rider_name": "Aarav Patel",
                "nominee_name": "Kiran Patel",
                "claim_type": "PTD",
                "incident_date": "2026-12-10",
                "beneficiary_name": "Aarav Patel",
                "upi_reference": "SBIL-IMPS-901TEST1",
                "payout_amount": 600000,
                "ai_verification": "Verified in MongoDB test.",
                "status": "APPROVED FOR INSTANT PAYOUT",
            }
        )
        assert claim["id"] == "CLM-901"
        assert claim["claim_type"] == "PTD"
        assert claim["beneficiary_name"] == "Aarav Patel"

        settled = await db.mark_policy_settled("RIDER-901")
        assert settled is not None
        assert settled["policy_status"] == "CLAIM_SETTLED"

        txns = await db.get_rider_transactions("RIDER-901")
        assert len(txns) == 1 and txns[0]["id"] == "TXN-901"

        dash = await db.get_dashboard_data()
        assert len(dash["riders"]) == 2
        assert len(dash["claims"]) == 1
        assert dash["high_risk_shifts"] == 1
        assert dash["total_transactions"] == 2

    asyncio.run(_run())


def test_ptd_claim_settlement_and_duplicate_block(tmp_path: Path) -> None:
    with _make_test_client(tmp_path) as client:
        ptd_cert = client.get("/api/sample-certificate?rider_id=RIDER-101&claim_type=PTD")
        assert ptd_cert.status_code == 200
        assert ptd_cert.headers["content-type"] == "image/png"
        with Image.open(io.BytesIO(ptd_cert.content)) as img:
            assert img.info.get("sachet_doc_type") == "PTD"
            assert img.info.get("sachet_name") == "Ramesh Kumar"
            assert img.info.get("sachet_rider_id") == "RIDER-101"
            assert str(img.info.get("sachet_cert_id") or "").startswith("PTD-SBISK-")
            assert img.info.get("sachet_incident_date")

        death_cert = client.get("/api/sample-certificate?rider_id=RIDER-101&claim_type=DEATH")
        assert death_cert.status_code == 200
        with Image.open(io.BytesIO(death_cert.content)) as img:
            assert img.info.get("sachet_doc_type") == "DEATH"

        # Approve PTD claim: beneficiary is surviving policyholder, policy becomes CLAIM_SETTLED
        res = client.post(
            "/api/verify-claim",
            data={"rider_id": "RIDER-101", "claim_type": "PTD"},
            files={"document": ("sample_ptd_RIDER-101.png", ptd_cert.content, "image/png")},
        )
        assert res.status_code == 200
        body = res.json()
        assert body["claim"]["status"] == "APPROVED FOR INSTANT PAYOUT"
        assert body["claim"]["claim_type"] == "PTD"
        assert body["claim"]["beneficiary_name"] == "Ramesh Kumar"
        assert body["claim"]["payout_amount"] == 300000
        assert body["claim"]["upi_reference"].startswith("SBIL-IMPS-")
        assert body["policy_status"] == "CLAIM_SETTLED"
        assert body["continuity_audit"]["continuity_passed"] is True
        assert body["continuity_audit"]["trailing_7day_rides"] >= 1
        assert body["upi_receipt"]["upi_reference"] == body["claim"]["upi_reference"]
        assert body["upi_receipt"]["beneficiary_name"] == "Ramesh Kumar"
        assert body["upi_receipt"]["beneficiary_role"] == "Surviving Policyholder (100% PTD)"
        assert body["upi_receipt"]["claim_type"] == "PTD"
        assert body["upi_receipt"]["payout_amount"] == 300000

        # Settled policy cannot complete new rides
        blocked_ride = client.post(
            "/api/complete-ride",
            json={"rider_id": "RIDER-101", "ride_earning": 80, "is_rain_or_night": False},
        )
        assert blocked_ride.status_code == 409

        # Duplicate claim on settled policy is flagged with zero payout
        dup = client.post(
            "/api/verify-claim",
            data={"rider_id": "RIDER-101", "claim_type": "DEATH"},
            files={"document": ("sample_mortality_RIDER-101.png", death_cert.content, "image/png")},
        )
        assert dup.status_code == 200
        dbody = dup.json()
        assert dbody["claim"]["status"] == "FLAGGED FOR MANUAL REVIEW"
        assert dbody["claim"]["payout_amount"] == 0
        assert dbody["upi_receipt"] is None
        assert dbody["policy_status"] == "CLAIM_SETTLED"
        assert dbody["continuity_audit"]["policy_is_active"] is False
        assert dbody["continuity_audit"]["continuity_passed"] is False

        dash = client.get("/api/dashboard").json()
        assert dash["riders"][0]["policy_status"] == "CLAIM_SETTLED"
        assert dash["summary"]["active_policies"] == 0
        assert dash["summary"]["settled_policies"] == 1
        assert dash["summary"]["total_active_cover"] == 0


def test_strict_7day_continuity_gate_blocks_zero_ride_then_approves_after_ride(tmp_path: Path) -> None:
    with _make_test_client(tmp_path) as client:
        onboard = client.post(
            "/api/onboard-voice",
            json={"transcript": "Mera naam Arjun Mehta hai, umar 28 saal, wife Kavita nominee"},
        )
        assert onboard.status_code == 200
        rider = onboard.json()["rider"]
        rider_id = rider["id"]

        # 1. Newly onboarded 0-ride rider is blocked even with a valid certificate
        cert = client.get(f"/api/sample-certificate?rider_id={rider_id}&claim_type=DEATH")
        assert cert.status_code == 200
        blocked = client.post(
            "/api/verify-claim",
            data={"rider_id": rider_id, "claim_type": "DEATH"},
            files={"document": (f"sample_mortality_{rider_id}.png", cert.content, "image/png")},
        )
        assert blocked.status_code == 200
        bbody = blocked.json()
        assert bbody["claim"]["status"] == "FLAGGED FOR MANUAL REVIEW"
        assert bbody["claim"]["payout_amount"] == 0
        assert bbody["upi_receipt"] is None
        assert bbody["policy_status"] == "ACTIVE"
        assert bbody["continuity_audit"]["policy_is_active"] is True
        assert bbody["continuity_audit"]["has_paid_premium"] is False
        assert bbody["continuity_audit"]["trailing_7day_rides"] == 0
        assert bbody["continuity_audit"]["continuity_passed"] is False

        # 2. Complete 1 surge ride -> paid premium > 0 and trailing 7-day ride present
        ride = client.post(
            "/api/complete-ride",
            json={"rider_id": rider_id, "ride_earning": 95, "is_rain_or_night": True},
        )
        assert ride.status_code == 200

        # 3. Lapsed incident date (15 days after last ride) is blocked by 7-day window
        lapsed_date = (datetime.now(timezone.utc) + timedelta(days=15)).date().isoformat()
        lapsed = client.post(
            "/api/verify-claim",
            data={"rider_id": rider_id, "claim_type": "DEATH", "incident_date": lapsed_date},
            files={"document": (f"sample_mortality_{rider_id}.png", cert.content, "image/png")},
        )
        assert lapsed.status_code == 200
        lbody = lapsed.json()
        assert lbody["claim"]["status"] == "FLAGGED FOR MANUAL REVIEW"
        assert lbody["claim"]["payout_amount"] == 0
        assert lbody["continuity_audit"]["has_paid_premium"] is True
        assert lbody["continuity_audit"]["trailing_7day_rides"] == 0
        assert lbody["continuity_audit"]["continuity_passed"] is False

        # 4. Claim within trailing 7-day window succeeds and pays nominee Rs 6,00,000
        approved = client.post(
            "/api/verify-claim",
            data={"rider_id": rider_id, "claim_type": "DEATH"},
            files={"document": (f"sample_mortality_{rider_id}.png", cert.content, "image/png")},
        )
        assert approved.status_code == 200
        abody = approved.json()
        assert abody["claim"]["status"] == "APPROVED FOR INSTANT PAYOUT"
        assert abody["claim"]["payout_amount"] == 600000
        assert abody["claim"]["beneficiary_name"] == "Kavita"
        assert abody["upi_receipt"]["beneficiary_name"] == "Kavita"
        assert abody["policy_status"] == "CLAIM_SETTLED"
        assert abody["continuity_audit"]["continuity_passed"] is True
        assert abody["continuity_audit"]["trailing_7day_rides"] == 1


def test_cross_type_certificate_mismatch_and_partial_ptd_rejected(tmp_path: Path) -> None:
    with _make_test_client(tmp_path) as client:
        death_cert = client.get("/api/sample-certificate?rider_id=RIDER-101&claim_type=DEATH").content
        ptd_cert = client.get("/api/sample-certificate?rider_id=RIDER-101&claim_type=PTD").content

        # PTD cert submitted for DEATH claim -> flagged cleanly, policy stays ACTIVE
        cross1 = client.post(
            "/api/verify-claim",
            data={"rider_id": "RIDER-101", "claim_type": "DEATH"},
            files={"document": ("ptd.png", ptd_cert, "image/png")},
        )
        assert cross1.status_code == 200
        c1 = cross1.json()
        assert c1["claim"]["status"] == "FLAGGED FOR MANUAL REVIEW"
        assert c1["claim"]["payout_amount"] == 0
        assert c1["upi_receipt"] is None
        assert c1["policy_status"] == "ACTIVE"
        assert "mismatch" in c1["claim"]["ai_verification"].lower()

        # DEATH cert submitted for PTD claim -> flagged cleanly, policy stays ACTIVE
        cross2 = client.post(
            "/api/verify-claim",
            data={"rider_id": "RIDER-101", "claim_type": "PTD"},
            files={"document": ("death.png", death_cert, "image/png")},
        )
        assert cross2.status_code == 200
        c2 = cross2.json()
        assert c2["claim"]["status"] == "FLAGGED FOR MANUAL REVIEW"
        assert c2["claim"]["payout_amount"] == 0
        assert c2["upi_receipt"] is None
        assert c2["policy_status"] == "ACTIVE"
        assert "mismatch" in c2["claim"]["ai_verification"].lower()

        # Partial disability (40%) metadata rejected for 100% PTD claim
        buf = io.BytesIO()
        meta = PngImagePlugin.PngInfo()
        meta.add_text("sachet_doc_type", "PTD")
        meta.add_text("sachet_name", "Ramesh Kumar")
        meta.add_text("sachet_cert_id", "PTD-PARTIAL-40")
        meta.add_text("sachet_disability_pct", "40")
        Image.new("RGB", (400, 300), (240, 245, 250)).save(buf, format="PNG", pnginfo=meta)

        partial = client.post(
            "/api/verify-claim",
            data={"rider_id": "RIDER-101", "claim_type": "PTD"},
            files={"document": ("partial.png", buf.getvalue(), "image/png")},
        )
        assert partial.status_code == 200
        pbody = partial.json()
        assert pbody["claim"]["status"] == "FLAGGED FOR MANUAL REVIEW"
        assert pbody["claim"]["payout_amount"] == 0
        assert pbody["policy_status"] == "ACTIVE"


def test_sqlite_legacy_migration_and_full_kpi_counts(tmp_path: Path) -> None:
    db_file = tmp_path / "legacy_sachet.db"
    now = datetime.now(timezone.utc)
    with sqlite3.connect(db_file) as conn:
        conn.executescript(
            """
            CREATE TABLE riders (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                age INTEGER NOT NULL,
                nominee_name TEXT NOT NULL,
                nominee_relation TEXT NOT NULL,
                total_earnings REAL NOT NULL DEFAULT 0,
                total_premium_paid REAL NOT NULL DEFAULT 0,
                active_cover INTEGER NOT NULL DEFAULT 200000,
                policy_status TEXT NOT NULL DEFAULT 'ACTIVE',
                rides_completed INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            );
            CREATE TABLE micro_transactions (
                id TEXT PRIMARY KEY,
                rider_id TEXT NOT NULL,
                ride_earning REAL NOT NULL,
                premium_deducted REAL NOT NULL,
                risk_level TEXT NOT NULL,
                cover_granted INTEGER NOT NULL,
                created_at TEXT NOT NULL
            );
            CREATE TABLE claims (
                id TEXT PRIMARY KEY,
                rider_id TEXT NOT NULL,
                rider_name TEXT NOT NULL,
                nominee_name TEXT NOT NULL,
                payout_amount INTEGER NOT NULL,
                ai_verification TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'APPROVED FOR INSTANT PAYOUT',
                created_at TEXT NOT NULL
            );
            """
        )
        conn.execute(
            """
            INSERT INTO riders VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            ("RIDER-101", "Ramesh Kumar", 27, "Sunita Devi", "Wife", 1600.0, 68.0, 600000, "ACTIVE", 22, now.isoformat()),
        )
        # Insert 22 transactions: oldest 12 are HIGH RISK, newest 10 are NORMAL SHIFT
        for i in range(22):
            ts = (now - timedelta(minutes=22 - i)).isoformat()
            is_high = i < 12
            conn.execute(
                "INSERT INTO micro_transactions VALUES (?, ?, ?, ?, ?, ?, ?)",
                (
                    f"TXN-LEG-{i:02d}",
                    "RIDER-101",
                    75.0,
                    4.0 if is_high else 2.0,
                    "HIGH RISK (Night/Rain 2X Boost)" if is_high else "NORMAL SHIFT",
                    600000 if is_high else 300000,
                    ts,
                ),
            )
        conn.execute(
            "INSERT INTO claims VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            ("CLM-LEGACY", "RIDER-101", "Ramesh Kumar", "Sunita Devi", 0, "Legacy note", "FLAGGED FOR MANUAL REVIEW", now.isoformat()),
        )
        conn.commit()

    settings = Settings(
        gemini_api_key="",
        mongodb_uri="",
        mongodb_db_name="sbi_sachet_kavach",
        supabase_url="",
        supabase_key="",
        sqlite_path=db_file,
        uploads_dir=tmp_path / "uploads",
        cors_origins=["*"],
    )
    app = create_app(settings=settings)
    with TestClient(app) as client:
        dash = client.get("/api/dashboard")
        assert dash.status_code == 200
        dbody = dash.json()
        assert len(dbody["transactions"]) == 20
        assert dbody["summary"]["total_transactions"] == 22
        assert dbody["summary"]["high_risk_shifts"] == 12
        assert dbody["claims"][0]["claim_type"] == "DEATH"
        assert dbody["claims"][0]["beneficiary_name"] == "Sunita Devi"


def test_normalize_mongodb_uri_escapes_special_chars() -> None:
    raw = "mongodb+srv://sachet_user:Pass@word#123@cluster0.example.mongodb.net/?retryWrites=true"
    normalized = normalize_mongodb_uri(raw)
    assert normalized == (
        "mongodb+srv://sachet_user:Pass%40word%23123@cluster0.example.mongodb.net/?retryWrites=true"
    )
    already_clean = "mongodb+srv://sachet_user:SimplePass123@cluster0.example.mongodb.net/?retryWrites=true"
    assert normalize_mongodb_uri(already_clean) == already_clean
    assert normalize_mongodb_uri("your_mongodb_atlas_uri_here") == ""


def test_actuarial_metrics_and_stress_test(tmp_path: Path) -> None:
    with _make_test_client(tmp_path) as client:
        metrics_res = client.get("/api/actuarial/metrics")
        assert metrics_res.status_code == 200
        mbody = metrics_res.json()

        live = mbody["live_metrics"]
        assert live["active_policies"] == 1
        assert live["settled_policies"] == 0
        assert live["total_riders"] == 1
        assert live["daily_micro_premium_pool"] > 0
        assert live["annualized_run_rate"] == round(live["daily_micro_premium_pool"] * 365.0, 2)
        assert live["active_cover_exposure"] == 300000
        assert live["expected_monthly_mortality_ptd_reserve"] > 0
        assert live["reinsurance_stop_loss_cover"] > 0
        assert live["sustainability_status"] in {"SURPLUS", "BALANCED", "MONITOR"}
        assert live["storage_mode"] == "sqlite-local"

        default_stress = mbody["default_stress_test"]
        assert default_stress["inputs"]["active_riders"] == 25000
        assert default_stress["inputs"]["avg_daily_rides"] == 14
        assert default_stress["inputs"]["high_risk_share"] == 0.35
        assert default_stress["inputs"]["claim_incidence_bps"] == 12.0
        assert default_stress["monthly_premium_pool"] > 0

        surplus_res = client.post(
            "/api/actuarial/stress-test",
            json={
                "active_riders": 25000,
                "avg_daily_rides": 14,
                "high_risk_share": 0.25,
                "claim_incidence_bps": 5.0,
            },
        )
        assert surplus_res.status_code == 200
        sdata = surplus_res.json()
        assert sdata["sustainability_status"] == "SURPLUS"
        assert sdata["solvency_ratio"] >= 1.50

        monsoon_res = client.post(
            "/api/actuarial/stress-test",
            json={
                "active_riders": 50000,
                "avg_daily_rides": 6,
                "high_risk_share": 0.80,
                "claim_incidence_bps": 35.0,
            },
        )
        assert monsoon_res.status_code == 200
        mdata = monsoon_res.json()
        assert mdata["reinsurance_buffer"] > 0
        assert mdata["expected_monthly_claim_outflow"] > 0
        assert mdata["sustainability_status"] in {"BALANCED", "MONITOR"}

        bad_stress = client.post(
            "/api/actuarial/stress-test",
            json={"active_riders": 0, "high_risk_share": 1.5},
        )
        assert bad_stress.status_code == 422


def test_coi_pdf_generation_and_hmac_qr_verification(tmp_path: Path) -> None:
    from backend.app.services.certificate_gen import sign_coi_token

    with _make_test_client(tmp_path) as client:
        pdf_res = client.get("/api/riders/RIDER-101/coi.pdf")
        assert pdf_res.status_code == 200
        assert pdf_res.headers["content-type"] == "application/pdf"
        assert "SBI_Sachet_Kavach_COI_RIDER-101.pdf" in pdf_res.headers.get("content-disposition", "")
        assert pdf_res.content.startswith(b"%PDF")

        missing_pdf = client.get("/api/riders/RIDER-MISSING/coi.pdf")
        assert missing_pdf.status_code == 404

        bad_pdf_id = client.get("/api/riders/bad!id/coi.pdf")
        assert bad_pdf_id.status_code == 400

        valid_sig = sign_coi_token("RIDER-101", 300000, "ACTIVE")
        ok_verify = client.get(f"/api/coi/verify?rider_id=RIDER-101&sig={valid_sig}")
        assert ok_verify.status_code == 200
        vdata = ok_verify.json()
        assert vdata["valid"] is True
        assert vdata["rider_id"] == "RIDER-101"
        assert vdata["active_cover"] == 300000
        assert vdata["policy_status"] == "ACTIVE"

        tampered = client.get("/api/coi/verify?rider_id=RIDER-101&sig=TAMPERED00000000")
        assert tampered.status_code == 200
        assert tampered.json()["valid"] is False

        missing_verify = client.get(f"/api/coi/verify?rider_id=RIDER-MISSING&sig={valid_sig}")
        assert missing_verify.status_code == 200
        assert missing_verify.json()["valid"] is False
        assert missing_verify.json()["policy_status"] == "NOT_FOUND"

        # Cover upgrade invalidates old 300k cover seal and validates new 600k cover seal
        ride = client.post(
            "/api/complete-ride",
            json={"rider_id": "RIDER-101", "ride_earning": 85, "is_rain_or_night": True},
        )
        assert ride.status_code == 200
        stale_verify = client.get(f"/api/coi/verify?rider_id=RIDER-101&sig={valid_sig}")
        assert stale_verify.status_code == 200
        assert stale_verify.json()["valid"] is False

        upgraded_sig = sign_coi_token("RIDER-101", 600000, "ACTIVE")
        new_verify = client.get(f"/api/coi/verify?rider_id=RIDER-101&sig={upgraded_sig}")
        assert new_verify.status_code == 200
        assert new_verify.json()["valid"] is True
        assert new_verify.json()["active_cover"] == 600000


def test_whatsapp_bot_simulator_all_actions_and_languages(tmp_path: Path) -> None:
    with _make_test_client(tmp_path) as client:
        # 1. status in Hindi
        st = client.post(
            "/api/whatsapp/simulate",
            json={"rider_id": "RIDER-101", "action": "status", "language": "hi-IN"},
        )
        assert st.status_code == 200
        sbody = st.json()
        assert sbody["rider_id"] == "RIDER-101"
        assert len(sbody["bot_messages"]) >= 1
        assert "RIDER-101" in sbody["bot_messages"][0]
        assert sbody["nominee_sos_card"] is None
        assert sbody["transaction"] is None

        # 2. start_shift (high-risk Rain/Night 2X) in Hinglish updates rider & ledger
        sh = client.post(
            "/api/whatsapp/simulate",
            json={
                "rider_id": "RIDER-101",
                "action": "start_shift",
                "language": "hinglish",
                "is_rain_or_night": True,
                "ride_earning": 75.0,
            },
        )
        assert sh.status_code == 200
        shbody = sh.json()
        assert shbody["transaction"] is not None
        assert shbody["transaction"]["premium_deducted"] == 4.0
        assert shbody["transaction"]["cover_granted"] == 600000
        assert shbody["rider"]["active_cover"] == 600000
        assert shbody["rider"]["rides_completed"] == 7
        assert shbody["rider"]["total_premium_paid"] == 22.0

        # 3. nominee_card in Marathi emits verifiable Section-39 QR seal
        nc = client.post(
            "/api/whatsapp/simulate",
            json={"rider_id": "RIDER-101", "action": "nominee_card", "language": "mr-IN"},
        )
        assert nc.status_code == 200
        ncbody = nc.json()
        card = ncbody["nominee_sos_card"]
        assert card is not None
        assert ncbody["nominee_card"] == card
        assert card["policy_id"] == "RIDER-101"
        assert card["nominee_name"] == "Sunita Devi"
        assert card["active_cover"] == 600000
        qr_check = client.get(
            f"/api/coi/verify?rider_id=RIDER-101&sig={card['verification_sig']}"
        )
        assert qr_check.status_code == 200
        assert qr_check.json()["valid"] is True

        # 4. claim_help in Tamil
        ch = client.post(
            "/api/whatsapp/simulate",
            json={"rider_id": "RIDER-101", "action": "claim_help", "language": "ta-IN"},
        )
        assert ch.status_code == 200
        chbody = ch.json()
        assert chbody["claim_setu_cta"] is True
        assert "100%" in chbody["bot_messages"][0]
        assert "PTD" in chbody["bot_messages"][0]

        # 5. Free-text message routing in English triggers start_shift
        ft = client.post(
            "/api/whatsapp/simulate",
            json={
                "rider_id": "RIDER-101",
                "action": "status",
                "language": "en-IN",
                "is_rain_or_night": False,
                "message": "Start my morning delivery shift now",
            },
        )
        assert ft.status_code == 200
        ftbody = ft.json()
        assert ftbody["transaction"] is not None
        assert ftbody["rider"]["rides_completed"] == 8
        assert ftbody["rider"]["active_cover"] == 300000

        # 6. Settle policy and confirm start_shift handles CLAIM_SETTLED gracefully (200, no txn)
        settle = client.post(
            "/api/verify-claim",
            data={"rider_id": "RIDER-101", "claim_type": "DEATH"},
        )
        assert settle.status_code == 200
        assert settle.json()["policy_status"] == "CLAIM_SETTLED"

        settled_shift = client.post(
            "/api/whatsapp/simulate",
            json={"rider_id": "RIDER-101", "action": "start_shift", "language": "en-IN"},
        )
        assert settled_shift.status_code == 200
        ssbody = settled_shift.json()
        assert ssbody["transaction"] is None
        assert ssbody["rider"]["policy_status"] == "CLAIM_SETTLED"
        assert "CLAIM_SETTLED" in ssbody["bot_messages"][0]

        missing_wa = client.post(
            "/api/whatsapp/simulate",
            json={"rider_id": "RIDER-MISSING", "action": "status"},
        )
        assert missing_wa.status_code == 404


def test_parse_claim_voice_and_dual_doc_forensic_verify_claim(tmp_path: Path) -> None:
    with _make_test_client(tmp_path) as client:
        # 1. Voice claim parser: DEATH vs 100% PTD
        death_voice = client.post(
            "/api/parse-claim-voice",
            json={
                "transcript": "Mere pati Ramesh Kumar ka 2026-12-09 ko dehaant ho gaya, death claim darj karna hai.",
                "language": "hinglish",
            },
        )
        assert death_voice.status_code == 200
        dv = death_voice.json()
        assert dv["claim_type"] == "DEATH"
        assert dv["incident_date"] == "2026-12-09"
        assert dv["spoken_name"] == "Ramesh Kumar"
        assert dv["summary"]

        ptd_voice = client.post(
            "/api/parse-claim-voice",
            json={
                "transcript": "Ramesh Kumar ko kal 100% permanent total disability paralysis ho gaya hai, PTD claim submit karna hai.",
                "language": "hi-IN",
            },
        )
        assert ptd_voice.status_code == 200
        pv = ptd_voice.json()
        assert pv["claim_type"] == "PTD"
        assert pv["incident_date"] is not None
        assert pv["spoken_name"] == "Ramesh Kumar"

        # 2. Sample nominee KYC PNG + metadata
        kyc_r101 = client.get("/api/sample-kyc?rider_id=RIDER-101")
        assert kyc_r101.status_code == 200
        assert kyc_r101.headers["content-type"] == "image/png"
        with Image.open(io.BytesIO(kyc_r101.content)) as img:
            assert img.info.get("sachet_doc_type") == "NOMINEE_KYC"
            assert img.info.get("sachet_rider_id") == "RIDER-101"
            assert img.info.get("sachet_nominee_name") == "Sunita Devi"

        missing_kyc = client.get("/api/sample-kyc?rider_id=RIDER-MISSING")
        assert missing_kyc.status_code == 404

        # 3. Onboard second rider + complete 1 shift for dual-doc & VPA forensic tests
        onboard2 = client.post(
            "/api/onboard-voice",
            json={"transcript": "My name is Anita Sharma, age 30, nominee mother Lakshmi Devi"},
        )
        assert onboard2.status_code == 200
        rider2_id = onboard2.json()["rider"]["id"]
        ride2 = client.post(
            "/api/complete-ride",
            json={"rider_id": rider2_id, "ride_earning": 80, "is_rain_or_night": False},
        )
        assert ride2.status_code == 200

        death_cert_r2 = client.get(f"/api/sample-certificate?rider_id={rider2_id}&claim_type=DEATH")
        assert death_cert_r2.status_code == 200
        kyc_r2 = client.get(f"/api/sample-kyc?rider_id={rider2_id}")
        assert kyc_r2.status_code == 200

        # Non-image kyc_document rejected with 400
        bad_kyc = client.post(
            "/api/verify-claim",
            data={"rider_id": rider2_id, "claim_type": "DEATH"},
            files={
                "document": (f"sample_death_{rider2_id}.png", death_cert_r2.content, "image/png"),
                "kyc_document": ("bad_kyc.txt", b"not-an-image", "text/plain"),
            },
        )
        assert bad_kyc.status_code == 400

        # Dual-doc mismatch: RIDER-101 KYC uploaded for Anita Sharma's claim -> flagged!
        kyc_mismatch = client.post(
            "/api/verify-claim",
            data={"rider_id": rider2_id, "claim_type": "DEATH"},
            files={
                "document": (f"sample_death_{rider2_id}.png", death_cert_r2.content, "image/png"),
                "kyc_document": ("wrong_kyc.png", kyc_r101.content, "image/png"),
            },
        )
        assert kyc_mismatch.status_code == 200
        km = kyc_mismatch.json()
        assert km["claim"]["status"] == "FLAGGED FOR MANUAL REVIEW"
        assert km["claim"]["payout_amount"] == 0
        assert km["upi_receipt"] is None
        assert km["policy_status"] == "ACTIVE"
        assert km["forensic_report"]["kyc_cross_checked"] is True
        assert km["forensic_report"]["identity_match_score"] < 50
        assert len(km["forensic_report"]["tamper_flags"]) >= 1

        # Fraudulent UPI VPA rejected cleanly even when primary cert + KYC match
        fraud_vpa = client.post(
            "/api/verify-claim",
            data={
                "rider_id": rider2_id,
                "claim_type": "DEATH",
                "upi_vpa": "fraud@upi",
            },
            files={
                "document": (f"sample_death_{rider2_id}.png", death_cert_r2.content, "image/png"),
                "kyc_document": ("kyc_r2.png", kyc_r2.content, "image/png"),
            },
        )
        assert fraud_vpa.status_code == 200
        fv = fraud_vpa.json()
        assert fv["claim"]["status"] == "FLAGGED FOR MANUAL REVIEW"
        assert fv["claim"]["payout_amount"] == 0
        assert fv["upi_receipt"] is None
        assert fv["policy_status"] == "ACTIVE"
        assert fv["forensic_report"]["penny_drop_verified"] is False
        assert fv["forensic_report"]["upi_vpa"] == "fraud@upi"
        assert "fraud@upi" in fv["continuity_audit"]["reason"].lower()

        # Valid primary cert + matching Nominee KYC + valid VPA + voice transcript -> APPROVED!
        valid_claim = client.post(
            "/api/verify-claim",
            data={
                "rider_id": rider2_id,
                "claim_type": "DEATH",
                "upi_vpa": "lakshmi.devi@okaxis",
                "claim_voice_transcript": "Anita Sharma ki kal mrityu ho gayi hai.",
            },
            files={
                "document": (f"sample_death_{rider2_id}.png", death_cert_r2.content, "image/png"),
                "kyc_document": ("kyc_r2.png", kyc_r2.content, "image/png"),
            },
        )
        assert valid_claim.status_code == 200
        vc = valid_claim.json()
        assert vc["claim"]["status"] == "APPROVED FOR INSTANT PAYOUT"
        assert vc["claim"]["payout_amount"] == 300000
        assert vc["claim"]["beneficiary_name"] == "Lakshmi Devi"
        assert vc["policy_status"] == "CLAIM_SETTLED"
        assert vc["upi_receipt"]["upi_vpa"] == "lakshmi.devi@okaxis"
        assert vc["forensic_report"]["kyc_cross_checked"] is True
        assert vc["forensic_report"]["identity_match_score"] >= 90
        assert vc["forensic_report"]["penny_drop_verified"] is True
        assert vc["forensic_report"]["tamper_flags"] == []
