"""FastAPI application for SBI Life Sachet Kavach (Pay-As-You-Earn Micro Term-Life Protection)."""

from __future__ import annotations

import asyncio
import io
import re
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
from .schemas import (
    ClaimResponse,
    ParseClaimVoiceRequest,
    RideCompleteRequest,
    StressTestRequest,
    VoiceOnboardRequest,
    WhatsAppSimRequest,
)
from .services.actuarial_engine import compute_actuarial_summary, simulate_stress_test
from .services.ai_service import (
    extract_claim_from_voice,
    extract_rider_from_voice,
    verify_claim_document,
    verify_claim_forensics,
)
from .services.certificate_gen import (
    generate_coi_pdf,
    generate_sample_mortality_certificate,
    generate_sample_nominee_kyc,
    generate_sample_ptd_certificate,
    sign_coi_token,
    verify_coi_token,
)
from .services.risk_engine import fetch_weather_snapshot, risk_engine

MAX_UPLOAD_BYTES = 5 * 1024 * 1024
MAX_MULTIPART_BYTES = (MAX_UPLOAD_BYTES * 2) + 128 * 1024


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


async def _read_and_validate_upload(
    upload: UploadFile | None,
    label: str = "document",
) -> tuple[bytes | None, str | None]:
    """Read an optional image UploadFile within size bounds and verify PIL readability."""
    if upload is None or not upload.filename:
        return None, None
    raw = await upload.read(MAX_UPLOAD_BYTES + 1)
    if len(raw) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=413,
            detail=f"Uploaded {label} exceeds the 5 MB maximum size.",
        )
    if not raw:
        return None, None
    _validate_image_bytes(raw)
    return raw, upload.content_type


_WHATSAPP_QUICK_REPLIES = [
    {"action": "status", "label": "Mera Cover Check"},
    {"action": "start_shift", "label": "Shift Start (+Rs 75)"},
    {"action": "nominee_card", "label": "Nominee SOS Card Bhejein"},
    {"action": "claim_help", "label": "Claim Kaise Karein?"},
]
_WHATSAPP_VALID_ACTIONS = {"status", "start_shift", "nominee_card", "claim_help"}


def _normalize_whatsapp_language(raw_lang: str | None) -> str:
    """Normalize language code into hi, hinglish, mr, ta, or en."""
    val = str(raw_lang or "hi-IN").strip().lower()
    if "hinglish" in val:
        return "hinglish"
    if val.startswith("mr") or "marathi" in val:
        return "mr"
    if val.startswith("ta") or "tamil" in val:
        return "ta"
    if val.startswith("en") or "english" in val:
        return "en"
    return "hi"


_WA_SHIFT_RE = re.compile(
    r"(?:shift|ride|delivery|start|shuru|chal|kamai|boost|\brain\b|night|baarish|\braat\b|शिफ्ट|राइड|शुरू|बारिश|रात|ஷிப்ட்|மழை)",
    re.IGNORECASE,
)
_WA_NOMINEE_RE = re.compile(
    r"(?:nominee|card|\bsos\b|\bcoi\b|certificate|\bpdf\b|\bqr\b|patni|wife|mother|\bmaa\b|family|parivar|bhej|share|sec.?39|kagaz|नॉमिनी|कार्ड|परिवार|प्रमाणपत्र|நாமினி|அட்டை)",
    re.IGNORECASE,
)
_WA_CLAIM_RE = re.compile(
    r"(?:claim|setu|death|mrityu|dehaant|nidhan|\bptd\b|disability|viklang|divyang|paralysis|payout|\bupi\b|\bimps\b|kaise|\bhelp\b|madad|sahayata|क्लेम|दावा|मृत्यु|विकलांग|दिव्यांग|मदद|கிளைம்|உதவி)",
    re.IGNORECASE,
)


def _classify_whatsapp_intent(action: str | None, message: str | None) -> str:
    """Resolve explicit WhatsApp bot action or route free-text message intent."""
    cleaned_action = str(action or "").strip().lower()
    cleaned_msg = str(message or "").strip()
    if cleaned_msg and cleaned_action in {"", "status", "auto", "message", "text"}:
        if _WA_SHIFT_RE.search(cleaned_msg):
            return "start_shift"
        if _WA_NOMINEE_RE.search(cleaned_msg):
            return "nominee_card"
        if _WA_CLAIM_RE.search(cleaned_msg):
            return "claim_help"
        return "status"
    if cleaned_action in _WHATSAPP_VALID_ACTIONS:
        return cleaned_action
    return "status"


def _format_inr_plain(amount: float | int) -> str:
    value = float(amount or 0)
    if value.is_integer():
        return f"Rs. {int(value):,}"
    return f"Rs. {value:,.2f}"


def _build_whatsapp_status_reply(rider: dict[str, Any], lang: str) -> str:
    cover_str = _format_inr_plain(rider.get("active_cover") or 0)
    prem_str = _format_inr_plain(rider.get("total_premium_paid") or 0)
    templates = {
        "hi": (
            f"नमस्ते {rider['name']} जी! आपकी पॉलिसी {rider['id']} ({rider['policy_status']}) सक्रिय है। "
            f"वर्तमान टर्म लाइफ व 100% PTD कवर: {cover_str} | कुल राइड्स: {rider['rides_completed']} | "
            f"कुल प्रीमियम: {prem_str} | नॉमिनी: {rider['nominee_name']} ({rider['nominee_relation']})।"
        ),
        "hinglish": (
            f"Namaste {rider['name']} ji! Aapki Sachet Kavach policy {rider['id']} ({rider['policy_status']}) active hai. "
            f"Current Term Life & 100% PTD Cover: {cover_str} | Rides: {rider['rides_completed']} | "
            f"Total Premium: {prem_str} | Nominee: {rider['nominee_name']} ({rider['nominee_relation']})."
        ),
        "mr": (
            f"नमस्कार {rider['name']}! तुमची सचेत कवच पॉलिसी {rider['id']} ({rider['policy_status']}) सक्रिय आहे. "
            f"सध्याचे टर्म लाइफ आणि 100% PTD संरक्षण: {cover_str} | राइड्स: {rider['rides_completed']} | "
            f"नॉमिनी: {rider['nominee_name']} ({rider['nominee_relation']})।"
        ),
        "ta": (
            f"வணக்கம் {rider['name']}! உங்கள் சசேத் கவாச் பாலிசி {rider['id']} ({rider['policy_status']}) செயலில் உள்ளது. "
            f"டர்ம் லைஃப் & 100% PTD காப்பீடு: {cover_str} | பயணங்கள்: {rider['rides_completed']} | "
            f"நாமினி: {rider['nominee_name']} ({rider['nominee_relation']})."
        ),
        "en": (
            f"Hello {rider['name']}! Policy {rider['id']} is {rider['policy_status']}. "
            f"Active Term Life Death & 100% PTD Cover: {cover_str} | Insured Rides: {rider['rides_completed']} | "
            f"Premium Paid: {prem_str} | Sec-39 Nominee: {rider['nominee_name']} ({rider['nominee_relation']})."
        ),
    }
    return templates.get(lang, templates["hi"])


def _build_whatsapp_settled_reply(rider: dict[str, Any], lang: str) -> str:
    cover_str = _format_inr_plain(rider.get("active_cover") or 0)
    templates = {
        "hi": f"पॉलिसी {rider['id']} पहले से {rider['policy_status']} है ({cover_str} टर्म लाइफ कवर का निपटान हो चुका है)। नई शिफ्ट कटौती बंद है।",
        "hinglish": f"Policy {rider['id']} pehle se {rider['policy_status']} hai ({cover_str} payout settled ho chuka hai). Nayi shift micro-deduction band hai.",
        "mr": f"पॉलिसी {rider['id']} आधीच {rider['policy_status']} झाली आहे ({cover_str}). नवीन शिफ्ट कपात बंद आहे.",
        "ta": f"பாலிசி {rider['id']} ஏற்கனவே {rider['policy_status']} ஆகிவிட்டது ({cover_str}). புதிய ஷிப்ட் பிடித்தம் நிறுத்தப்பட்டுள்ளது.",
        "en": f"Policy {rider['id']} is already {rider['policy_status']} ({cover_str} benefit settled). New shift micro-deductions are closed.",
    }
    return templates.get(lang, templates["hi"])


def _build_whatsapp_shift_reply(
    rider: dict[str, Any],
    txn: dict[str, Any],
    lang: str,
    is_rain_or_night: bool,
) -> str:
    earning_str = _format_inr_plain(txn.get("ride_earning") or 75)
    fee_str = _format_inr_plain(txn.get("premium_deducted") or 2)
    cover_str = _format_inr_plain(rider.get("active_cover") or 0)
    tier_tag = (
        "2X Night/Rain Boost"
        if is_rain_or_night or "HIGH" in str(txn.get("risk_level") or "").upper()
        else "Normal Shift"
    )
    templates = {
        "hi": (
            f"शिफ्ट शुरू! +{earning_str} कमाई दर्ज हुई और {fee_str} सचेत माइक्रो-प्रीमियम ({tier_tag}) कटा। "
            f"आपका टर्म लाइफ और 100% PTD सुरक्षा कवर अब {cover_str} है। नॉमिनी: {rider['nominee_name']} ({rider['nominee_relation']})।"
        ),
        "hinglish": (
            f"Shift started! +{earning_str} earning log hui aur {fee_str} Sachet micro-premium ({tier_tag}) deduct hua. "
            f"Aapka Term Life & 100% PTD cover ab {cover_str} active hai! Nominee: {rider['nominee_name']} ({rider['nominee_relation']})."
        ),
        "mr": (
            f"शिफ्ट सुरू! +{earning_str} कमाई नोंदवली गेली आणि {fee_str} सचेत प्रीमियम ({tier_tag}) वजा झाला. "
            f"तुमचे टर्म लाइफ आणि 100% PTD संरक्षण आता {cover_str} सक्रिय आहे."
        ),
        "ta": (
            f"ஷிப்ட் தொடங்கியது! +{earning_str} வருமானம் மற்றும் {fee_str} சசேத் பிரீமியம் ({tier_tag}) பிடித்தம் செய்யப்பட்டது. "
            f"உங்கள் டர்ம் லைஃப் & 100% PTD காப்பீடு இப்போது {cover_str} செயலில் உள்ளது."
        ),
        "en": (
            f"Shift active! Logged +{earning_str} earning and deducted {fee_str} micro-premium ({tier_tag}). "
            f"Your Term Life Death & 100% PTD cover is now {cover_str}. Nominee: {rider['nominee_name']} ({rider['nominee_relation']})."
        ),
    }
    return templates.get(lang, templates["hi"])


def _build_whatsapp_nominee_card(rider: dict[str, Any], lang: str) -> tuple[str, dict[str, Any]]:
    active_cover = int(float(rider.get("active_cover") or 0))
    policy_status = str(rider.get("policy_status") or "ACTIVE").strip().upper()
    sig = sign_coi_token(rider["id"], active_cover, policy_status)
    cover_str = _format_inr_plain(active_cover)
    share_text = "\n".join(
        [
            "*SBI Life Sachet Kavach — Sec-39 Nominee SOS Card*",
            f"Policy ID: {rider['id']}",
            f"Policyholder: {rider['name']}",
            f"Registered Nominee (Sec 39): {rider['nominee_name']} ({rider['nominee_relation']})",
            f"Active Term Life & 100% PTD Cover: {cover_str}",
            f"Policy Status: {policy_status}",
            f"Verification Seal: {sig}",
            "Claim Setu Helpline: Submit Term Life Death / 100% PTD claim for instant IMPS/UPI payout.",
        ]
    )
    templates = {
        "hi": (
            f"{rider['nominee_name']} ({rider['nominee_relation']}) के लिए Section-39 नॉमिनी SOS कार्ड तैयार है। "
            "आप इसे WhatsApp पर परिवार को भेज सकते हैं या Official COI PDF डाउनलोड कर सकते हैं।"
        ),
        "hinglish": (
            f"{rider['nominee_name']} ({rider['nominee_relation']}) ke liye Section-39 Nominee SOS Card ready hai. "
            "Isse WhatsApp par family ko forward karein ya Official COI PDF download karein."
        ),
        "mr": (
            f"{rider['nominee_name']} ({rider['nominee_relation']}) यांच्यासाठी Section-39 नॉमिनी SOS कार्ड तयार आहे. "
            "तुम्ही हे कुटुंबासोबत शेअर करू शकता किंवा अधिकृत COI PDF डाउनलोड करू शकता."
        ),
        "ta": (
            f"{rider['nominee_name']} ({rider['nominee_relation']}) அவர்களுக்கான Section-39 நாமினி SOS அட்டை தயார். "
            "இதை குடும்பத்தினருடன் பகிரலாம் அல்லது அதிகாரப்பூர்வ COI PDF பதிவிறக்கலாம்."
        ),
        "en": (
            f"Section-39 Nominee SOS Policy Card is ready for {rider['nominee_name']} ({rider['nominee_relation']}). "
            "Forward this card on WhatsApp or download the Official COI PDF below."
        ),
    }
    card_payload = {
        "policy_id": rider["id"],
        "policyholder_name": rider["name"],
        "nominee_name": rider["nominee_name"],
        "nominee_relation": rider["nominee_relation"],
        "active_cover": active_cover,
        "policy_status": policy_status,
        "section_39_clause": "IRDAI Section 39 Registered Term Life & 100% PTD Nominee",
        "verification_sig": sig,
        "share_text": share_text,
    }
    return templates.get(lang, templates["hi"]), card_payload


def _build_whatsapp_claim_help_reply(rider: dict[str, Any], lang: str) -> str:
    templates = {
        "hi": (
            f"क्लेम सेतु में केवल 2 जीवन सुरक्षा श्रेणियां हैं: (1) टर्म लाइफ मृत्यु क्लेम (राशि नॉमिनी {rider['nominee_name']} को IMPS/UPI से) "
            f"और (2) 100% स्थायी पूर्ण विकलांगता (PTD) क्लेम (राशि स्वयं पॉलिसीधारक {rider['name']} को)। 7-दिन सक्रिय राइड जांच के बाद तुरंत भुगतान होता है।"
        ),
        "hinglish": (
            f"Claim Setu mein sirf 2 Term Life claims cover hain: (1) Term Life Death Claim (payout Sec-39 Nominee {rider['nominee_name']} ko instant IMPS/UPI par) "
            f"aur (2) 100% Permanent Total Disability / PTD Claim (payout surviving rider {rider['name']} ko). 7-day continuity check ke baad instant settlement hota hai."
        ),
        "mr": (
            f"क्लेम सेतूमध्ये फक्त २ संरक्षण दावे आहेत: (१) टर्म लाइफ मृत्यू दावा (रक्कम नॉमिनी {rider['nominee_name']} यांना) "
            f"आणि (२) 100% कायमस्वरूपी पूर्ण अपंगत्व (PTD) दावा (रक्कम पॉलिसीधारक {rider['name']} यांना). ७ दिवसांच्या राइड सातत्य तपासणीनंतर त्वरित UPI पेआउट मिळते."
        ),
        "ta": (
            f"கிளைம் சேதுவில் 2 பாதுகாப்பு கோரிக்கைகள் மட்டுமே உள்ளன: (1) டர்ம் லைஃப் இறப்பு கோரிக்கை (நாமினி {rider['nominee_name']} அவர்களுக்கு) "
            f"மற்றும் (2) 100% நிரந்தர முழு ஊனமுற்றோர் (PTD) கோரிக்கை ({rider['name']} அவர்களுக்கு). 7 நாள் தொடர்ச்சி சோதனைக்குப் பின் உடனடி UPI பணம் வழங்கப்படும்."
        ),
        "en": (
            f"Claim Setu covers strictly two life-protection benefits: (1) Term Life Mortality (Death) paid instantly via IMPS/UPI to Sec-39 Nominee {rider['nominee_name']}, "
            f"and (2) 100% Permanent Total Disability (PTD) paid directly to surviving policyholder {rider['name']}, verified via 7-day micro-ledger continuity."
        ),
    }
    return templates.get(lang, templates["hi"])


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
        upi_vpa: Optional[str] = Form(None),
        claim_voice_transcript: Optional[str] = Form(None),
        kyc_document: Optional[UploadFile] = File(None),
    ) -> dict[str, Any]:
        await ensure_initialized()
        resolved_claim_type = _normalize_claim_type(claim_type)
        incident_dt, resolved_incident_date = _parse_incident_datetime(incident_date)
        safe_id = _require_safe_id(rider_id)
        rider = await db.get_rider(safe_id)
        if not rider:
            raise HTTPException(status_code=404, detail="Rider not found")

        file_bytes, mime_type = await _read_and_validate_upload(document, label="document")
        kyc_bytes, kyc_mime = await _read_and_validate_upload(kyc_document, label="KYC document")
        cleaned_upi_vpa = (upi_vpa or "").strip().lower() or None
        cleaned_voice_transcript = (claim_voice_transcript or "").strip() or None

        ai_summary, ai_engine, doc_verified = await asyncio.to_thread(
            verify_claim_document,
            rider["name"],
            rider["nominee_name"],
            file_bytes,
            mime_type,
            resolved_claim_type,
        )

        forensic_report = await asyncio.to_thread(
            verify_claim_forensics,
            rider,
            resolved_claim_type,
            ai_summary,
            doc_verified,
            kyc_bytes,
            kyc_mime,
            cleaned_upi_vpa,
        )
        kyc_passed = not (
            bool(forensic_report.get("kyc_cross_checked"))
            and int(forensic_report.get("identity_match_score") or 0) < 50
        )
        vpa_passed = not (
            cleaned_upi_vpa is not None
            and not bool(forensic_report.get("penny_drop_verified"))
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
                and kyc_passed
                and vpa_passed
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
                resolved_vpa = forensic_report.get("upi_vpa") or cleaned_upi_vpa
                upi_receipt: dict[str, Any] | None = {
                    "upi_reference": upi_reference,
                    "beneficiary_name": beneficiary_name,
                    "beneficiary_role": beneficiary_role,
                    "payout_amount": payout_amount,
                    "claim_type": resolved_claim_type,
                    "settlement_rail": "IMPS / UPI Instant Settlement (SBI Life Claim Setu)",
                    "settled_at": settled_at,
                    "upi_vpa": resolved_vpa,
                }
                final_audit_reason = audit_reason
                final_ai_summary = (
                    f"{ai_summary} Vernacular voice declaration logged."
                    if cleaned_voice_transcript
                    else ai_summary
                )
            else:
                resulting_policy_status = str(latest_rider.get("policy_status") or "ACTIVE")
                claim_status = "FLAGGED FOR MANUAL REVIEW"
                payout_amount = 0
                upi_reference = None
                upi_receipt = None
                forensic_flags_text = "; ".join(forensic_report.get("tamper_flags") or [])
                if not policy_is_active or not continuity_passed:
                    final_audit_reason = audit_reason
                    final_ai_summary = f"{audit_reason} [{ai_summary}]"
                elif not doc_verified:
                    final_audit_reason = (
                        "7-day micro-ledger continuity passed, but uploaded claim document "
                        "failed AI/OCR verification."
                    )
                    final_ai_summary = ai_summary
                elif not kyc_passed:
                    detail = forensic_flags_text or str(
                        forensic_report.get("forensic_summary")
                        or "Dual-document KYC identity score below threshold."
                    )
                    final_audit_reason = (
                        f"7-day micro-ledger continuity passed, but dual-document KYC cross-check "
                        f"flagged claim ({forensic_report['identity_match_score']}% match): {detail}"
                    )
                    final_ai_summary = (
                        f"Dual-document KYC cross-check flagged claim for manual review "
                        f"({forensic_report['identity_match_score']}% identity match): {detail}"
                    )
                elif not vpa_passed:
                    detail = forensic_flags_text or str(
                        forensic_report.get("forensic_summary")
                        or f"UPI VPA '{cleaned_upi_vpa}' failed NPCI penny-drop verification."
                    )
                    final_audit_reason = (
                        f"7-day micro-ledger continuity passed, but NPCI UPI penny-drop validation "
                        f"flagged beneficiary VPA '{cleaned_upi_vpa}': {detail}"
                    )
                    final_ai_summary = (
                        f"NPCI UPI VPA penny-drop flagged claim for manual review: {detail}"
                    )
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
            "forensic_report": forensic_report,
        }

    @api.get("/actuarial/metrics", tags=["Actuarial Analytics"])
    async def get_actuarial_metrics() -> dict[str, Any]:
        await ensure_initialized()
        data = await db.get_dashboard_data()
        riders = data["riders"]
        txns = data["transactions"]
        claims = data["claims"]
        live_metrics = compute_actuarial_summary(riders, txns, claims)
        live_metrics["approved_claims"] = sum(
            1 for c in claims if "APPROVED" in str(c.get("status") or "").upper()
        )
        live_metrics["storage_mode"] = db.storage_mode
        default_stress_test = simulate_stress_test(
            active_riders=25000,
            avg_daily_rides=14,
            high_risk_share=0.35,
            claim_incidence_bps=12.0,
        )
        return {
            "live_metrics": live_metrics,
            "default_stress_test": default_stress_test,
        }

    @api.post("/actuarial/stress-test", tags=["Actuarial Analytics"])
    async def post_actuarial_stress_test(payload: StressTestRequest) -> dict[str, Any]:
        await ensure_initialized()
        return simulate_stress_test(
            active_riders=payload.active_riders,
            avg_daily_rides=payload.avg_daily_rides,
            high_risk_share=payload.high_risk_share,
            claim_incidence_bps=payload.claim_incidence_bps,
        )

    @api.get("/riders/{rider_id}/coi.pdf", tags=["Certificate of Insurance"])
    async def download_rider_coi_pdf(rider_id: str) -> Response:
        await ensure_initialized()
        safe_id = _require_safe_id(rider_id)
        rider = await db.get_rider(safe_id)
        if not rider:
            raise HTTPException(status_code=404, detail="Rider not found")
        pdf_bytes = await asyncio.to_thread(generate_coi_pdf, rider)
        return Response(
            content=pdf_bytes,
            media_type="application/pdf",
            headers={
                "Content-Disposition": f'attachment; filename="SBI_Sachet_Kavach_COI_{safe_id}.pdf"'
            },
        )

    @api.get("/coi/verify", tags=["Certificate of Insurance"])
    async def verify_coi_qr(
        rider_id: str = Query(..., max_length=80),
        sig: str = Query(default="", max_length=128),
    ) -> dict[str, Any]:
        await ensure_initialized()
        safe_id = _require_safe_id(rider_id)
        rider = await db.get_rider(safe_id)
        if not rider:
            return {
                "valid": False,
                "rider_id": safe_id,
                "policy_status": "NOT_FOUND",
                "active_cover": 0,
                "message": f"Policy {safe_id} not found in SBI Life Sachet Kavach registry.",
            }
        return verify_coi_token(safe_id, sig, rider=rider)

    @api.post("/whatsapp/simulate", tags=["WhatsApp Bot"])
    async def simulate_whatsapp(payload: WhatsAppSimRequest) -> dict[str, Any]:
        await ensure_initialized()
        safe_id = _require_safe_id(payload.rider_id)
        rider = await db.get_rider(safe_id)
        if not rider:
            raise HTTPException(status_code=404, detail="Rider not found")

        lang = _normalize_whatsapp_language(payload.language)
        resolved_action = _classify_whatsapp_intent(payload.action, payload.message)
        txn: dict[str, Any] | None = None
        risk: dict[str, Any] | None = None
        nominee_card_payload: dict[str, Any] | None = None

        if resolved_action == "start_shift":
            if str(rider.get("policy_status") or "").strip().upper() != "ACTIVE":
                reply_text = _build_whatsapp_settled_reply(rider, lang)
            else:
                risk = await fetch_weather_snapshot(
                    city="Bengaluru",
                    is_rain_or_night=payload.is_rain_or_night,
                )
                txn_id = f"TXN-{str(uuid.uuid4())[:6].upper()}"
                async with write_lock:
                    latest_rider = await db.get_rider(safe_id)
                    if not latest_rider:
                        raise HTTPException(status_code=404, detail="Rider not found")
                    if str(latest_rider.get("policy_status") or "").strip().upper() != "ACTIVE":
                        rider = latest_rider
                        risk = None
                        reply_text = _build_whatsapp_settled_reply(rider, lang)
                    else:
                        result = await db.complete_ride_atomic(
                            rider_id=safe_id,
                            ride_earning=float(payload.ride_earning),
                            deduction=float(risk["deduction"]),
                            risk_level=str(risk["risk_level"]),
                            cover_granted=int(risk["cover_granted"]),
                            txn_id=txn_id,
                        )
                        if result is None:
                            raise HTTPException(status_code=404, detail="Rider not found")
                        rider, txn = result
                        reply_text = _build_whatsapp_shift_reply(
                            rider, txn, lang, payload.is_rain_or_night
                        )
        elif resolved_action == "nominee_card":
            reply_text, nominee_card_payload = _build_whatsapp_nominee_card(rider, lang)
        elif resolved_action == "claim_help":
            reply_text = _build_whatsapp_claim_help_reply(rider, lang)
        else:
            reply_text = _build_whatsapp_status_reply(rider, lang)

        return {
            "rider_id": rider["id"],
            "action": resolved_action,
            "language": lang,
            "bot_messages": [reply_text],
            "reply_text": reply_text,
            "message": reply_text,
            "nominee_sos_card": nominee_card_payload,
            "nominee_card": nominee_card_payload,
            "rider": rider,
            "transaction": txn,
            "risk": risk,
            "claim_setu_cta": resolved_action == "claim_help",
            "quick_replies": _WHATSAPP_QUICK_REPLIES,
        }

    @api.post("/parse-claim-voice", tags=["Claims"])
    async def parse_claim_voice(payload: ParseClaimVoiceRequest) -> dict[str, Any]:
        await ensure_initialized()
        return await asyncio.to_thread(
            extract_claim_from_voice,
            payload.transcript,
            payload.language,
        )

    @api.get("/sample-kyc", tags=["Claims"])
    async def sample_kyc(
        rider_id: str = Query(..., max_length=80),
    ) -> Response:
        await ensure_initialized()
        safe_id = _require_safe_id(rider_id)
        rider = await db.get_rider(safe_id)
        if not rider:
            raise HTTPException(status_code=404, detail="Rider not found")
        png_bytes = await asyncio.to_thread(generate_sample_nominee_kyc, rider)
        return Response(
            content=png_bytes,
            media_type="image/png",
            headers={
                "Content-Disposition": f'inline; filename="sample_nominee_kyc_{safe_id}.png"'
            },
        )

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
