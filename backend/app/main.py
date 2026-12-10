"""FastAPI application for SBI Life Sachet Kavach (Pay-As-You-Earn Micro Term-Life Protection)."""

from __future__ import annotations

import asyncio
import io
import uuid
from contextlib import asynccontextmanager
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Optional

from fastapi import APIRouter, FastAPI, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from PIL import Image, UnidentifiedImageError

from .config import FRONTEND_DIST_DIR, Settings, get_settings
from .database import SachetKavachDB, validate_identifier
from .schemas import ClaimResponse, RideCompleteRequest, VoiceOnboardRequest
from .services.ai_service import extract_rider_from_voice, verify_claim_document
from .services.certificate_gen import (
    generate_sample_mortality_certificate,
    generate_sample_ptd_certificate,
)
from .services.risk_engine import fetch_weather_snapshot, risk_engine

MAX_UPLOAD_BYTES = 5 * 1024 * 1024
MAX_MULTIPART_BYTES = MAX_UPLOAD_BYTES + 64 * 1024


def _require_safe_id(value: str, label: str = "rider_id") -> str:
    try:
        return validate_identifier(value, label=label)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


def _validate_image_bytes(file_bytes: bytes) -> None:
    try:
        with Image.open(io.BytesIO(file_bytes)) as img:
            img.verify()
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise HTTPException(
            status_code=400,
            detail="Uploaded document must be a valid image (PNG, JPG, JPEG, or WEBP).",
        ) from exc


def _normalize_claim_type(raw_claim_type: str | None) -> str:
    resolved = (raw_claim_type or "DEATH").strip().upper()
    if resolved not in {"DEATH", "PTD"}:
        raise HTTPException(
            status_code=400,
            detail="claim_type must be 'DEATH' or 'PTD'.",
        )
    return resolved


def _parse_incident_datetime(raw_incident_date: str | None) -> tuple[datetime, str]:
    cleaned = (raw_incident_date or "").strip()
    if not cleaned:
        now_dt = datetime.now(timezone.utc)
        return now_dt, now_dt.date().isoformat()
    try:
        if "T" not in cleaned and " " not in cleaned and len(cleaned) == 10:
            parsed_date = date.fromisoformat(cleaned)
            return (
                datetime(
                    parsed_date.year,
                    parsed_date.month,
                    parsed_date.day,
                    23,
                    59,
                    59,
                    tzinfo=timezone.utc,
                ),
                parsed_date.isoformat(),
            )
        parsed_dt = datetime.fromisoformat(cleaned.replace("Z", "+00:00"))
        if parsed_dt.tzinfo is None:
            parsed_dt = parsed_dt.replace(tzinfo=timezone.utc)
        utc_dt = parsed_dt.astimezone(timezone.utc)
        return utc_dt, utc_dt.date().isoformat()
    except ValueError as exc:
        raise HTTPException(
            status_code=400,
            detail="Invalid incident_date format. Expected YYYY-MM-DD or ISO-8601 datetime.",
        ) from exc


def _evaluate_continuity_gate(
    rider: dict[str, Any],
    txns: list[dict[str, Any]],
    incident_dt: datetime,
    resolved_incident_date: str,
) -> tuple[bool, bool, int, bool, str]:
    policy_status = str(rider.get("policy_status") or "").strip().upper()
    policy_is_active = policy_status == "ACTIVE"
    total_premium_paid = float(rider.get("total_premium_paid") or 0.0)
    rides_completed = int(rider.get("rides_completed") or 0)
    has_paid_premium = total_premium_paid > 0.0 and rides_completed > 0

    window_start = incident_dt - timedelta(days=7)
    window_end = incident_dt + timedelta(days=1)
    trailing_7day_rides = 0
    for txn in txns:
        raw_ts = str(txn.get("created_at") or "").strip()
        if not raw_ts:
            continue
        try:
            txn_dt = datetime.fromisoformat(raw_ts.replace("Z", "+00:00"))
            if txn_dt.tzinfo is None:
                txn_dt = txn_dt.replace(tzinfo=timezone.utc)
            if window_start <= txn_dt <= window_end:
                trailing_7day_rides += 1
        except ValueError:
            continue

    continuity_passed = policy_is_active and has_paid_premium and trailing_7day_rides >= 1
    if not policy_is_active:
        reason = (
            f"Policy {rider['id']} status is '{rider.get('policy_status')}' (not ACTIVE). "
            "Duplicate or post-settlement claims cannot be auto-approved."
        )
    elif not has_paid_premium:
        reason = (
            f"Policyholder has {rides_completed} completed rides and Rs.{total_premium_paid:.2f} "
            "micro-premiums paid. At least 1 paid delivery shift is required to activate Term Life & PTD claim eligibility."
        )
    elif trailing_7day_rides < 1:
        reason = (
            f"Strict 7-day continuity check failed: 0 micro-deduction rides found within "
            f"[7d before .. 1d after] {resolved_incident_date}."
        )
    else:
        reason = (
            f"7-day continuity verified: Policy ACTIVE, Rs.{total_premium_paid:.2f} total premiums paid, "
            f"and {trailing_7day_rides} verified shift(s) within trailing 7 days of {resolved_incident_date}."
        )
    return policy_is_active, has_paid_premium, trailing_7day_rides, continuity_passed, reason


def create_app(
    settings: Settings | None = None,
    db_path: Path | str | None = None,
    frontend_dist_dir: Path | str | None = None,
) -> FastAPI:
    resolved_settings = settings or get_settings(
        db_path=db_path,
        frontend_dist_dir=frontend_dist_dir,
    )
    resolved_frontend_dist = (
        Path(frontend_dist_dir)
        if frontend_dist_dir is not None
        else resolved_settings.frontend_dist_dir
    )
    db = SachetKavachDB(resolved_settings)
    init_lock = asyncio.Lock()
    write_lock = asyncio.Lock()

    async def ensure_initialized() -> None:
        if not getattr(app.state, "initialized", False):
            async with init_lock:
                if not getattr(app.state, "initialized", False):
                    await db.init_db()
                    app.state.initialized = True

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        await ensure_initialized()
        yield

    app = FastAPI(
        title="SBI Life Sachet Kavach API",
        description=(
            "Pay-As-You-Earn Micro Term-Life & Permanent Total Disability Insurance "
            "for India's gig workers (SBI Life IdeationX 3.0)."
        ),
        version="1.0.0",
        lifespan=lifespan,
    )
    app.state.settings = resolved_settings
    app.state.db = db
    app.state.risk_engine = risk_engine
    app.state.frontend_dist_dir = resolved_frontend_dist
    app.state.initialized = False

    @app.middleware("http")
    async def enforce_upload_size_limit(request: Request, call_next):
        if request.method == "POST" and request.url.path == "/api/verify-claim":
            raw_cl = request.headers.get("content-length")
            if raw_cl:
                try:
                    if int(raw_cl) > MAX_MULTIPART_BYTES:
                        return JSONResponse(
                            status_code=413,
                            content={"detail": "Uploaded document exceeds the 5 MB limit."},
                        )
                except ValueError:
                    return JSONResponse(
                        status_code=400,
                        content={"detail": "Invalid Content-Length header."},
                    )
        return await call_next(request)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=resolved_settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    api = APIRouter(prefix="/api")

    async def _health_payload() -> dict[str, Any]:
        await ensure_initialized()
        index_file = resolved_frontend_dist / "index.html"
        return {
            "status": "ok",
            "service": "SBI Life Sachet Kavach",
            "mongodb_connected": db.storage_mode == "mongodb",
            "supabase_connected": db.storage_mode == "supabase",
            "storage_mode": db.storage_mode,
            "storage_error": db.storage_error,
            "gemini_connected": resolved_settings.gemini_enabled,
            "ai_mode": "gemini-3.5-flash-lite" if resolved_settings.gemini_enabled else "local-fallback",
            "ml_model": risk_engine.model_name,
            "ml_train_ms": risk_engine.train_duration_ms,
            "frontend_bundled": index_file.is_file(),
        }

    @app.get("/health", tags=["Health"])
    async def root_health() -> dict[str, Any]:
        return await _health_payload()

    @api.get("/health", tags=["Health"])
    async def api_health() -> dict[str, Any]:
        return await _health_payload()

    @api.post("/onboard-voice", tags=["Voice Onboarding"])
    async def onboard_voice(payload: VoiceOnboardRequest) -> dict[str, Any]:
        await ensure_initialized()
        info = await asyncio.to_thread(
            extract_rider_from_voice, payload.transcript, payload.language
        )

        age_val = int(info.get("age", 25))
        if age_val < 18 or age_val > 65:
            raise HTTPException(
                status_code=422,
                detail=f"Age {age_val} is outside eligible Term Life Insurance age band (18–65).",
            )

        rider_id = f"RIDER-{str(uuid.uuid4())[:6].upper()}"
        new_rider = {
            "id": rider_id,
            "name": info.get("name", "Rohan Verma"),
            "age": age_val,
            "nominee_name": info.get("nominee_name", "Rekha Verma"),
            "nominee_relation": info.get("nominee_relation", "Mother"),
            "total_earnings": 0.0,
            "total_premium_paid": 0.0,
            "active_cover": 200000,
            "policy_status": "ACTIVE",
            "rides_completed": 0,
        }

        async with write_lock:
            created = await db.insert_rider(new_rider)

        confirmation_text_hi = (
            f"नमस्ते {created['name']} जी, आपकी एसबीआई लाइफ सचेत कवच पॉलिसी "
            f"{created['id']} सक्रिय हो गई है। ₹2,00,000 का शुरुआती टर्म लाइफ कवर चालू है "
            f"और नॉमिनी {created['nominee_name']} ({created['nominee_relation']}) दर्ज हैं।"
        )
        return {
            "rider": created,
            "ai_engine": info.get("ai_engine", "local-fallback"),
            "confirmation_text_hi": confirmation_text_hi,
        }

    @api.post("/complete-ride", tags=["Pay-As-You-Earn Engine"])
    async def complete_ride(payload: RideCompleteRequest) -> dict[str, Any]:
        await ensure_initialized()
        safe_id = _require_safe_id(payload.rider_id)
        existing_rider = await db.get_rider(safe_id)
        if not existing_rider:
            raise HTTPException(status_code=404, detail="Rider not found")
        if str(existing_rider.get("policy_status") or "").strip().upper() != "ACTIVE":
            raise HTTPException(
                status_code=409,
                detail=f"Policy {safe_id} is {existing_rider.get('policy_status')} and cannot accrue new rides.",
            )

        risk = await fetch_weather_snapshot(
            city=payload.city or "Bengaluru",
            lat=payload.lat,
            lon=payload.lon,
            is_rain_or_night=payload.is_rain_or_night,
        )
        txn_id = f"TXN-{str(uuid.uuid4())[:6].upper()}"

        async with write_lock:
            latest_rider = await db.get_rider(safe_id)
            if not latest_rider:
                raise HTTPException(status_code=404, detail="Rider not found")
            if str(latest_rider.get("policy_status") or "").strip().upper() != "ACTIVE":
                raise HTTPException(
                    status_code=409,
                    detail=f"Policy {safe_id} is {latest_rider.get('policy_status')} and cannot accrue new rides.",
                )
            result = await db.complete_ride_atomic(
                rider_id=safe_id,
                ride_earning=payload.ride_earning,
                deduction=float(risk["deduction"]),
                risk_level=str(risk["risk_level"]),
                cover_granted=int(risk["cover_granted"]),
                txn_id=txn_id,
            )

        if result is None:
            raise HTTPException(status_code=404, detail="Rider not found")

        updated_rider, txn = result
        return {
            "rider": updated_rider,
            "transaction": txn,
            "risk": risk,
        }

    @api.get("/weather-preview", tags=["Risk Engine"])
    async def weather_preview(
        city: str = Query(default="Bengaluru", max_length=80),
        lat: float | None = Query(default=None, ge=-90.0, le=90.0),
        lon: float | None = Query(default=None, ge=-180.0, le=180.0),
        is_rain_or_night: bool = Query(default=False),
    ) -> dict[str, Any]:
        await ensure_initialized()
        return await fetch_weather_snapshot(
            city=city,
            lat=lat,
            lon=lon,
            is_rain_or_night=is_rain_or_night,
        )

    @api.get("/riders/{rider_id}/transactions", tags=["Riders"])
    async def get_rider_transactions(rider_id: str) -> dict[str, Any]:
        await ensure_initialized()
        safe_id = _require_safe_id(rider_id)
        rider = await db.get_rider(safe_id)
        if not rider:
            raise HTTPException(status_code=404, detail="Rider not found")
        txns = await db.get_rider_transactions(safe_id)
        return {"rider": rider, "transactions": txns}

    @api.get("/sample-certificate", tags=["Claims"])
    async def sample_certificate(
        rider_id: str = Query(default="RIDER-101", max_length=80),
        claim_type: str = Query(default="DEATH", max_length=16),
        incident_date: str | None = Query(default=None, max_length=32),
        date_of_death: str | None = Query(default=None, max_length=32),
    ) -> Response:
        await ensure_initialized()
        resolved_claim_type = _normalize_claim_type(claim_type)
        safe_id = _require_safe_id(rider_id)
        rider = await db.get_rider(safe_id)
        if not rider:
            raise HTTPException(status_code=404, detail="Rider not found")
        resolved_date = (incident_date or date_of_death or "").strip() or None
        if resolved_claim_type == "PTD":
            png_bytes = generate_sample_ptd_certificate(rider=rider, incident_date=resolved_date)
            filename = f'sample_ptd_{rider["id"]}.png'
        else:
            png_bytes = generate_sample_mortality_certificate(rider=rider, date_of_death=resolved_date)
            filename = f'sample_mortality_{rider["id"]}.png'
        return Response(
            content=png_bytes,
            media_type="image/png",
            headers={"Content-Disposition": f'inline; filename="{filename}"'},
        )

    @api.post("/verify-claim", response_model=ClaimResponse, tags=["Claims"])
    async def verify_claim(
        rider_id: str = Form(...),
        claim_type: str = Form("DEATH"),
        incident_date: Optional[str] = Form(None),
        document: Optional[UploadFile] = File(None),
    ) -> dict[str, Any]:
        await ensure_initialized()
        resolved_claim_type = _normalize_claim_type(claim_type)
        incident_dt, resolved_incident_date = _parse_incident_datetime(incident_date)
        safe_id = _require_safe_id(rider_id)
        rider = await db.get_rider(safe_id)
        if not rider:
            raise HTTPException(status_code=404, detail="Rider not found")

        file_bytes: bytes | None = None
        mime_type: str | None = None
        if document is not None and document.filename:
            raw = await document.read(MAX_UPLOAD_BYTES + 1)
            if len(raw) > MAX_UPLOAD_BYTES:
                raise HTTPException(
                    status_code=413,
                    detail="Uploaded document exceeds the 5 MB maximum size.",
                )
            if raw:
                _validate_image_bytes(raw)
                file_bytes = raw
                mime_type = document.content_type

        ai_summary, ai_engine, doc_verified = await asyncio.to_thread(
            verify_claim_document,
            rider["name"],
            rider["nominee_name"],
            file_bytes,
            mime_type,
            resolved_claim_type,
        )

        async with write_lock:
            latest_rider = await db.get_rider(safe_id)
            if not latest_rider:
                raise HTTPException(status_code=404, detail="Rider not found")

            txns = await db.get_rider_transactions(safe_id, limit=200)
            ledger_active_rides = max(len(txns), int(latest_rider.get("rides_completed") or 0))

            (
                policy_is_active,
                has_paid_premium,
                trailing_7day_rides,
                continuity_passed,
                audit_reason,
            ) = _evaluate_continuity_gate(
                latest_rider, txns, incident_dt, resolved_incident_date
            )

            beneficiary_name = (
                latest_rider["nominee_name"]
                if resolved_claim_type == "DEATH"
                else latest_rider["name"]
            )
            beneficiary_role = (
                f"Registered Nominee ({latest_rider['nominee_relation']})"
                if resolved_claim_type == "DEATH"
                else "Surviving Policyholder (100% PTD)"
            )
            active_cover_amt = int(latest_rider.get("active_cover") or 0)
            approved = (
                policy_is_active
                and continuity_passed
                and doc_verified
                and active_cover_amt > 0
            )

            if approved:
                settled_rider = await db.mark_policy_settled(safe_id)
                resulting_policy_status = (
                    settled_rider["policy_status"] if settled_rider else "CLAIM_SETTLED"
                )
                claim_status = "APPROVED FOR INSTANT PAYOUT"
                payout_amount = active_cover_amt
                upi_reference: str | None = f"SBIL-IMPS-{uuid.uuid4().hex[:8].upper()}"
                settled_at = datetime.now(timezone.utc).isoformat()
                upi_receipt: dict[str, Any] | None = {
                    "upi_reference": upi_reference,
                    "beneficiary_name": beneficiary_name,
                    "beneficiary_role": beneficiary_role,
                    "payout_amount": payout_amount,
                    "claim_type": resolved_claim_type,
                    "settlement_rail": "IMPS / UPI Instant Settlement (SBI Life Claim Setu)",
                    "settled_at": settled_at,
                }
                final_audit_reason = audit_reason
                final_ai_summary = ai_summary
            else:
                resulting_policy_status = str(latest_rider.get("policy_status") or "ACTIVE")
                claim_status = "FLAGGED FOR MANUAL REVIEW"
                payout_amount = 0
                upi_reference = None
                upi_receipt = None
                if not policy_is_active or not continuity_passed:
                    final_audit_reason = audit_reason
                    final_ai_summary = f"{audit_reason} [{ai_summary}]"
                elif not doc_verified:
                    final_audit_reason = (
                        "7-day micro-ledger continuity passed, but uploaded claim document "
                        "failed AI/OCR verification."
                    )
                    final_ai_summary = ai_summary
                else:
                    final_audit_reason = "Active Term Life & PTD cover amount is zero."
                    final_ai_summary = f"{final_audit_reason} [{ai_summary}]"

            claim_record = {
                "id": f"CLM-{str(uuid.uuid4())[:6].upper()}",
                "rider_id": safe_id,
                "rider_name": latest_rider["name"],
                "nominee_name": latest_rider["nominee_name"],
                "claim_type": resolved_claim_type,
                "incident_date": resolved_incident_date,
                "beneficiary_name": beneficiary_name,
                "upi_reference": upi_reference,
                "payout_amount": payout_amount,
                "ai_verification": final_ai_summary,
                "status": claim_status,
            }
            saved_claim = await db.insert_claim(claim_record)

        return {
            "claim": saved_claim,
            "ai_engine": ai_engine,
            "ledger_active_rides": ledger_active_rides,
            "continuity_audit": {
                "policy_is_active": policy_is_active,
                "has_paid_premium": has_paid_premium,
                "trailing_7day_rides": trailing_7day_rides,
                "continuity_passed": continuity_passed,
                "reason": final_audit_reason,
            },
            "upi_receipt": upi_receipt,
            "policy_status": resulting_policy_status,
        }

    @api.get("/dashboard", tags=["SBI Life Dashboard"])
    async def get_dashboard() -> dict[str, Any]:
        await ensure_initialized()
        data = await db.get_dashboard_data()
        riders = data["riders"]
        txns = data["transactions"]
        claims = data["claims"]

        active_policies = sum(
            1 for r in riders if str(r.get("policy_status") or "ACTIVE").upper() == "ACTIVE"
        )
        settled_policies = sum(
            1 for r in riders if str(r.get("policy_status") or "").upper() == "CLAIM_SETTLED"
        )
        total_premium_pool = round(
            sum(float(r.get("total_premium_paid") or 0.0) for r in riders), 2
        )
        total_active_cover = sum(
            int(r.get("active_cover") or 0)
            for r in riders
            if str(r.get("policy_status") or "ACTIVE").upper() == "ACTIVE"
        )
        high_risk_rides = int(
            data.get("high_risk_shifts")
            if data.get("high_risk_shifts") is not None
            else sum(1 for t in txns if "HIGH RISK" in str(t.get("risk_level") or "").upper())
        )
        approved_claims = sum(
            1 for c in claims if "APPROVED" in str(c.get("status") or "").upper()
        )

        return {
            "riders": riders,
            "transactions": txns,
            "claims": claims,
            "summary": {
                "active_policies": active_policies,
                "settled_policies": settled_policies,
                "total_policies": len(riders),
                "total_premium_pool": total_premium_pool,
                "total_active_cover": total_active_cover,
                "high_risk_shifts": high_risk_rides,
                "total_transactions": int(data.get("total_transactions", len(txns))),
                "approved_claims": approved_claims,
                "storage_mode": db.storage_mode,
            },
        }

    @api.api_route(
        "/{unknown_path:path}",
        methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        include_in_schema=False,
    )
    async def api_not_found(unknown_path: str) -> JSONResponse:
        return JSONResponse(status_code=404, content={"detail": "API endpoint not found"})

    app.include_router(api)

    assets_dir = resolved_frontend_dist / "assets"
    if assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="frontend-assets")

    dist_root = resolved_frontend_dist.resolve()

    def _serve_frontend_path(full_path: str = "") -> Response:
        clean_path = full_path.lstrip("/")
        if clean_path == "api" or clean_path.startswith("api/"):
            return JSONResponse(status_code=404, content={"detail": "API endpoint not found"})

        if "\x00" in full_path:
            return JSONResponse(status_code=404, content={"detail": "Not found"})

        normalized_slashes = clean_path.replace("\\", "/")
        if clean_path and ".." in normalized_slashes.split("/"):
            return JSONResponse(status_code=404, content={"detail": "Not found"})

        if clean_path:
            candidate = (dist_root / clean_path).resolve()
            if not candidate.is_relative_to(dist_root):
                return JSONResponse(status_code=404, content={"detail": "Not found"})
            if candidate.is_file():
                return FileResponse(candidate)
            if clean_path == "assets" or clean_path.startswith("assets/"):
                return JSONResponse(status_code=404, content={"detail": "Asset not found"})

        index_file = (dist_root / "index.html").resolve()
        if not index_file.is_relative_to(dist_root) or not index_file.is_file():
            return JSONResponse(
                status_code=200,
                content={
                    "service": "SBI Life Sachet Kavach",
                    "status": "api-only",
                    "frontend_bundled": False,
                    "message": (
                        "Frontend bundle not found (frontend/dist/index.html missing). "
                        "Run 'npm run build' in frontend/ to serve the unified UI, "
                        "or access API routes under /api."
                    ),
                },
            )
        return FileResponse(index_file, media_type="text/html")

    @app.get("/", include_in_schema=False)
    async def serve_root() -> Response:
        return _serve_frontend_path("")

    @app.get("/{full_path:path}", include_in_schema=False)
    async def serve_spa(full_path: str) -> Response:
        return _serve_frontend_path(full_path)

    return app


app = create_app()
