"""Watermarked Demo Sample Mortality, 100% PTD, Nominee KYC & COI PDF generator."""

from __future__ import annotations

import hashlib
import hmac
import io
import json
import os
from datetime import date, timedelta
from pathlib import Path
from typing import Any

import qrcode
from PIL import Image, ImageDraw, ImageFont, PngImagePlugin

_DEFAULT_COI_HMAC_SECRET = "SBI-LIFE-SACHET-KAVACH-COI-HMAC-V1-2026"


def _get_coi_secret() -> bytes:
    secret = (os.getenv("SACHET_COI_SECRET") or "").strip() or _DEFAULT_COI_HMAC_SECRET
    return secret.encode("utf-8")


def _sign_coi_no_cover(rider_id: str, policy_status: str | None = None) -> str:
    clean_id = str(rider_id or "").strip()
    if policy_status is not None:
        payload = f"{clean_id}|{str(policy_status).strip().upper()}".encode("utf-8")
    else:
        payload = clean_id.encode("utf-8")
    return hmac.new(_get_coi_secret(), payload, hashlib.sha256).hexdigest()[:16].upper()


def sign_coi_token(rider_id: str, active_cover: int, policy_status: str) -> str:
    """Compute a deterministic 16-char uppercase HMAC-SHA256 COI verification seal."""
    clean_id = str(rider_id or "").strip()
    clean_cover = int(active_cover)
    clean_status = str(policy_status or "ACTIVE").strip().upper()
    payload = f"{clean_id}|{clean_cover}|{clean_status}".encode("utf-8")
    return hmac.new(_get_coi_secret(), payload, hashlib.sha256).hexdigest()[:16].upper()


def verify_coi_token(
    rider_id: str,
    sig: str,
    active_cover: int = 0,
    policy_status: str = "ACTIVE",
    rider: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Verify a COI QR HMAC-SHA256 token against explicit fields or a rider record."""
    clean_id = str(rider_id or "").strip()
    clean_sig = str(sig or "").strip().upper()

    if rider is not None:
        rider_record_id = str(rider.get("id") or clean_id).strip()
        resolved_cover = int(float(rider.get("active_cover") or 0))
        resolved_status = str(rider.get("policy_status") or "ACTIVE").strip().upper()
        id_matches = rider_record_id == clean_id
        expected_full = sign_coi_token(clean_id, resolved_cover, resolved_status)
        expected_no_cover = _sign_coi_no_cover(clean_id, resolved_status)
        expected_id_only = _sign_coi_no_cover(clean_id, None)
        sig_matches = bool(clean_sig) and (
            hmac.compare_digest(clean_sig, expected_full)
            or hmac.compare_digest(clean_sig, expected_no_cover)
            or hmac.compare_digest(clean_sig, expected_id_only)
        )
        valid = bool(clean_id) and id_matches and sig_matches
    else:
        resolved_cover = int(active_cover)
        resolved_status = str(policy_status or "ACTIVE").strip().upper()
        expected_full = sign_coi_token(clean_id, resolved_cover, resolved_status)
        valid = bool(clean_id) and bool(clean_sig) and hmac.compare_digest(clean_sig, expected_full)

    if valid:
        message = (
            f"COI HMAC-SHA256 seal verified for {clean_id} "
            f"({resolved_status}, Rs. {resolved_cover:,} Term Life & 100% PTD Cover)."
        )
    else:
        message = (
            f"COI signature verification failed for {clean_id or 'unknown rider'}. "
            "Seal may be tampered, invalid, or issued for another cover tier."
        )

    return {
        "valid": valid,
        "rider_id": clean_id,
        "policy_status": resolved_status,
        "active_cover": resolved_cover,
        "message": message,
    }


def _load_font(size: int, bold: bool = False) -> ImageFont.ImageFont | ImageFont.FreeTypeFont:
    candidates = (
        [
            "C:/Windows/Fonts/segoeuib.ttf",
            "C:/Windows/Fonts/arialbd.ttf",
            "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        ]
        if bold
        else [
            "C:/Windows/Fonts/segoeui.ttf",
            "C:/Windows/Fonts/arial.ttf",
            "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        ]
    )
    for font_path in candidates:
        if Path(font_path).is_file():
            try:
                return ImageFont.truetype(font_path, size=size)
            except OSError:
                continue
    try:
        return ImageFont.load_default(size=size)
    except TypeError:
        return ImageFont.load_default()


def _fit_bold_font(
    draw: ImageDraw.ImageDraw,
    text: str,
    max_width: int,
    start_size: int = 26,
    min_size: int = 16,
) -> ImageFont.ImageFont | ImageFont.FreeTypeFont:
    for size in range(start_size, min_size - 1, -1):
        font = _load_font(size, bold=True)
        bbox = draw.textbbox((0, 0), text, font=font)
        if (bbox[2] - bbox[0]) <= max_width:
            return font
    return _load_font(min_size, bold=True)


def _render_certificate_png(
    *,
    header_title: str,
    header_subtitle: str,
    badge_text: str,
    fields: list[tuple[str, str]],
    qr_payload: dict[str, Any],
    png_metadata: dict[str, str],
    accent_color: tuple[int, int, int, int],
    badge_fill: tuple[int, int, int, int],
    badge_text_color: tuple[int, int, int, int],
) -> bytes:
    """Render a standardized watermarked Claim Setu specimen PNG with QR seal & PngInfo."""
    width, height = 1000, 700
    canvas = Image.new("RGBA", (width, height), (248, 250, 252, 255))
    draw = ImageDraw.Draw(canvas)

    draw.rectangle([18, 18, width - 18, height - 18], outline=(15, 30, 70, 255), width=4)
    draw.rectangle([28, 28, width - 28, height - 28], outline=accent_color, width=2)

    draw.rectangle([28, 28, width - 28, 138], fill=(15, 30, 70, 255))
    draw.rectangle([28, 132, width - 28, 138], fill=accent_color)

    font_title = _fit_bold_font(draw, header_title, max_width=width - 112, start_size=26, min_size=16)
    font_subtitle = _load_font(16, bold=False)
    font_badge = _load_font(14, bold=True)
    font_label = _load_font(16, bold=True)
    font_value = _load_font(18, bold=False)
    font_small = _load_font(13, bold=False)

    draw.text((56, 48), header_title, fill=(255, 255, 255, 255), font=font_title)
    draw.text((56, 88), header_subtitle, fill=(203, 213, 225, 255), font=font_subtitle)

    badge_bbox = draw.textbbox((0, 0), badge_text, font=font_badge)
    badge_right = max(430, 56 + (badge_bbox[2] - badge_bbox[0]) + 34)
    draw.rounded_rectangle(
        [56, 158, min(badge_right, width - 56), 194],
        radius=6,
        fill=badge_fill,
        outline=accent_color,
        width=2,
    )
    draw.text((72, 166), badge_text, fill=badge_text_color, font=font_badge)

    y_pos = 222
    for label, value in fields:
        draw.text((58, y_pos), label, fill=(71, 85, 105, 255), font=font_label)
        draw.text((295, y_pos - 1), value, fill=(15, 23, 42, 255), font=font_value)
        draw.line([(56, y_pos + 32), (710, y_pos + 32)], fill=(226, 232, 240, 255), width=1)
        y_pos += 48

    qr_json = json.dumps(qr_payload, separators=(",", ":"))
    qr = qrcode.QRCode(version=2, box_size=5, border=2)
    qr.add_data(qr_json)
    qr.make(fit=True)
    qr_img = qr.make_image(fill_color="#0F1E46", back_color="#FFFFFF").convert("RGBA").resize((185, 185))

    draw.rounded_rectangle(
        [745, 215, 950, 465],
        radius=10,
        fill=(255, 255, 255, 255),
        outline=(203, 213, 225, 255),
        width=2,
    )
    canvas.paste(qr_img, (755, 225), qr_img)
    draw.text((766, 420), "QR VERIFICATION SEAL", fill=(15, 30, 70, 255), font=font_badge)
    draw.text((776, 440), "DEMO SPECIMEN ONLY", fill=(100, 116, 139, 255), font=font_small)

    draw.rectangle([28, height - 80, width - 28, height - 28], fill=(241, 245, 249, 255))
    draw.text(
        (56, height - 62),
        "Issued electronically under SBI Life Sachet Kavach Sandbox • Not valid for legal proceedings",
        fill=(71, 85, 105, 255),
        font=font_small,
    )

    watermark_layer = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    wm_draw = ImageDraw.Draw(watermark_layer)
    wm_font = _load_font(44, bold=True)
    wm_draw.text((135, 325), "DEMO SAMPLE DOCUMENT", fill=(220, 38, 38, 42), font=wm_font)
    canvas = Image.alpha_composite(canvas, watermark_layer).convert("RGB")

    png_meta = PngImagePlugin.PngInfo()
    for key, val in png_metadata.items():
        png_meta.add_text(key, val)

    output = io.BytesIO()
    canvas.save(output, format="PNG", pnginfo=png_meta)
    return output.getvalue()


def generate_sample_mortality_certificate(
    rider: dict[str, Any],
    date_of_death: str | None = None,
) -> bytes:
    """Render a watermarked Demo Sample Mortality Certificate PNG for Claim Setu."""
    resolved_dod = (date_of_death or "").strip() or (date.today() - timedelta(days=1)).isoformat()
    rider_id = str(rider.get("id", "RIDER-101"))
    cert_id = f"CERT-SBISK-{resolved_dod.replace('-', '')}-{rider_id}"
    rider_name = str(rider.get("name", "Ramesh Kumar"))
    nominee_name = str(rider.get("nominee_name", "Sunita Devi"))
    nominee_relation = str(rider.get("nominee_relation", "Wife"))
    cover_amt = int(float(rider.get("active_cover") or 300000))
    cover_display = f"Rs. {cover_amt:,}"
    issuing_authority = "Municipal Registrar of Births & Deaths (Demo Specimen)"

    fields = [
        ("Certificate No:", cert_id),
        ("Full Name of Deceased:", rider_name),
        ("Rider Policy ID:", rider_id),
        ("Date of Death:", resolved_dod),
        ("Registered Nominee:", f"{nominee_name} ({nominee_relation})"),
        ("Active Term Cover:", cover_display),
        ("Issuing Authority:", issuing_authority),
        ("Document Status:", "Official Demo Specimen for Claim Setu AI Pipeline"),
    ]
    qr_payload = {
        "issuer": "SBI Life Sachet Kavach Demo",
        "doc_type": "DEATH",
        "cert_id": cert_id,
        "rider_id": rider_id,
        "name": rider_name,
        "date_of_death": resolved_dod,
        "watermark": "DEMO SAMPLE DOCUMENT",
    }
    png_metadata = {
        "sachet_doc_type": "DEATH",
        "sachet_name": rider_name,
        "sachet_cert_id": cert_id,
        "sachet_dod": resolved_dod,
        "sachet_incident_date": resolved_dod,
        "sachet_rider_id": rider_id,
    }
    return _render_certificate_png(
        header_title="MUNICIPAL REGISTRAR OF BIRTHS & DEATHS • DEMO SAMPLE",
        header_subtitle="SBI Life Sachet Kavach — Pay-As-You-Earn Micro Term-Life Claim Specimen",
        badge_text="DEMO SAMPLE MORTALITY CERTIFICATE",
        fields=fields,
        qr_payload=qr_payload,
        png_metadata=png_metadata,
        accent_color=(217, 119, 6, 255),
        badge_fill=(254, 243, 199, 255),
        badge_text_color=(146, 64, 14, 255),
    )


def generate_sample_ptd_certificate(
    rider: dict[str, Any],
    incident_date: str | None = None,
) -> bytes:
    """Render a watermarked Demo Sample 100% Permanent Total Disability (PTD) Certificate PNG."""
    resolved_date = (incident_date or "").strip() or (date.today() - timedelta(days=1)).isoformat()
    rider_id = str(rider.get("id", "RIDER-101"))
    cert_id = f"PTD-SBISK-{resolved_date.replace('-', '')}-{rider_id}"
    rider_name = str(rider.get("name", "Ramesh Kumar"))
    cover_amt = int(float(rider.get("active_cover") or 300000))
    cover_display = f"Rs. {cover_amt:,}"
    issuing_authority = "State Chief Medical Board — Disability Wing (Demo Specimen)"

    fields = [
        ("Certificate No:", cert_id),
        ("Policyholder Name:", rider_name),
        ("Rider Policy ID:", rider_id),
        ("Date of Disability:", resolved_date),
        ("Disability Assessment:", "100% Permanent Total Disability (PTD)"),
        ("Payout Beneficiary:", f"{rider_name} (Surviving Policyholder)"),
        ("Active PTD Term Cover:", cover_display),
        ("Certifying Authority:", issuing_authority),
    ]
    qr_payload = {
        "issuer": "SBI Life Sachet Kavach Demo",
        "doc_type": "PTD",
        "cert_id": cert_id,
        "rider_id": rider_id,
        "name": rider_name,
        "incident_date": resolved_date,
        "disability_pct": 100,
        "watermark": "DEMO SAMPLE DOCUMENT",
    }
    png_metadata = {
        "sachet_doc_type": "PTD",
        "sachet_name": rider_name,
        "sachet_cert_id": cert_id,
        "sachet_incident_date": resolved_date,
        "sachet_rider_id": rider_id,
    }
    return _render_certificate_png(
        header_title="MEDICAL BOARD 100% PERMANENT TOTAL DISABILITY CERTIFICATE • DEMO SAMPLE",
        header_subtitle="SBI Life Sachet Kavach — 100% Permanent Total Disability (PTD) Claim Specimen",
        badge_text="DEMO SAMPLE 100% PTD CERTIFICATE",
        fields=fields,
        qr_payload=qr_payload,
        png_metadata=png_metadata,
        accent_color=(5, 150, 105, 255),
        badge_fill=(209, 250, 229, 255),
        badge_text_color=(6, 95, 70, 255),
    )


def generate_sample_certificate(
    rider: dict[str, Any],
    claim_type: str = "DEATH",
    incident_date: str | None = None,
) -> bytes:
    """Dispatch to either Mortality (DEATH) or 100% PTD sample certificate generator."""
    normalized = str(claim_type or "DEATH").strip().upper()
    if normalized == "PTD":
        return generate_sample_ptd_certificate(rider=rider, incident_date=incident_date)
    return generate_sample_mortality_certificate(rider=rider, date_of_death=incident_date)


def generate_coi_pdf(rider: dict[str, Any]) -> bytes:
    """Render a 1200x850 Term Life & 100% PTD Certificate of Insurance (COI) PDF."""
    width, height = 1200, 850
    rider_id = str(rider.get("id") or "RIDER-101").strip()
    rider_name = str(rider.get("name") or "Ramesh Kumar").strip()
    age_val = int(float(rider.get("age") or 27))
    nominee_name = str(rider.get("nominee_name") or "Sunita Devi").strip()
    nominee_relation = str(rider.get("nominee_relation") or "Wife").strip()
    active_cover = int(float(rider.get("active_cover") or 300000))
    policy_status = str(rider.get("policy_status") or "ACTIVE").strip().upper()
    rides_completed = int(float(rider.get("rides_completed") or 0))
    total_premium = float(rider.get("total_premium_paid") or 0.0)
    sig = sign_coi_token(rider_id, active_cover, policy_status)

    canvas = Image.new("RGBA", (width, height), (248, 250, 252, 255))
    draw = ImageDraw.Draw(canvas)

    navy = (15, 30, 70, 255)
    gold = (217, 119, 6, 255)
    draw.rectangle([18, 18, width - 18, height - 18], outline=navy, width=5)
    draw.rectangle([30, 30, width - 30, height - 30], outline=gold, width=2)

    draw.rectangle([30, 30, width - 30, 158], fill=navy)
    draw.rectangle([30, 150, width - 30, 158], fill=gold)

    header_title = "SBI LIFE SACHET KAVACH — CERTIFICATE OF INSURANCE"
    header_sub = (
        "Pay-As-You-Earn Micro Term-Life Insurance (Mortality + 100% Permanent Total Disability / PTD)"
    )
    font_title = _fit_bold_font(draw, header_title, max_width=width - 120, start_size=30, min_size=18)
    font_sub = _load_font(17, bold=False)
    font_badge = _load_font(15, bold=True)
    font_label = _load_font(17, bold=True)
    font_value = _load_font(19, bold=False)
    font_small = _load_font(14, bold=False)

    draw.text((60, 50), header_title, fill=(255, 255, 255, 255), font=font_title)
    draw.text((60, 98), header_sub, fill=(203, 213, 225, 255), font=font_sub)

    draw.rounded_rectangle(
        [60, 180, 690, 222],
        radius=8,
        fill=(239, 246, 255, 255),
        outline=(37, 99, 235, 255),
        width=2,
    )
    draw.text(
        (78, 191),
        "TERM LIFE & 100% PTD MICRO-POLICY SCHEDULE",
        fill=navy,
        font=font_badge,
    )

    is_active = policy_status == "ACTIVE"
    status_fill = (209, 250, 229, 255) if is_active else (254, 243, 199, 255)
    status_border = (5, 150, 105, 255) if is_active else (217, 119, 6, 255)
    status_text_col = (6, 95, 70, 255) if is_active else (146, 64, 14, 255)
    draw.rounded_rectangle(
        [860, 180, 1140, 222],
        radius=8,
        fill=status_fill,
        outline=status_border,
        width=2,
    )
    draw.text((882, 191), f"STATUS: {policy_status}", fill=status_text_col, font=font_badge)

    fields = [
        ("Policy / Rider ID:", rider_id),
        ("Policyholder Name & Age:", f"{rider_name} ({age_val} yrs • Eligible 18–65 Band)"),
        ("Section 39 Nominee:", f"{nominee_name} ({nominee_relation} — Sec-39 Nominee)"),
        ("Active Sum Assured:", f"Rs. {active_cover:,} (Term Life Death & 100% PTD)"),
        ("Protection Scope:", "Term Life Mortality + 100% Permanent Total Disability"),
        ("Ledger Continuity:", f"{rides_completed} insured shift(s) • Rs. {total_premium:.2f} paid"),
        ("HMAC-SHA256 Digital Seal:", f"{sig} (Cryptographic QR Verification)"),
    ]

    y_pos = 256
    for label, value in fields:
        draw.text((62, y_pos), label, fill=(71, 85, 105, 255), font=font_label)
        draw.text((330, y_pos - 1), value, fill=(15, 23, 42, 255), font=font_value)
        draw.line([(60, y_pos + 38), (835, y_pos + 38)], fill=(226, 232, 240, 255), width=1)
        y_pos += 62

    qr_payload = {
        "issuer": "SBI Life Sachet Kavach",
        "doc_type": "COI",
        "product": "Term Life & 100% PTD",
        "rider_id": rider_id,
        "name": rider_name,
        "nominee_name": nominee_name,
        "nominee_relation": nominee_relation,
        "active_cover": active_cover,
        "policy_status": policy_status,
        "sig": sig,
    }
    qr_json = json.dumps(qr_payload, separators=(",", ":"))
    qr = qrcode.QRCode(version=3, box_size=5, border=2)
    qr.add_data(qr_json)
    qr.make(fit=True)
    qr_img = (
        qr.make_image(fill_color="#0F1E46", back_color="#FFFFFF")
        .convert("RGBA")
        .resize((220, 220))
    )

    draw.rounded_rectangle(
        [870, 250, 1140, 560],
        radius=12,
        fill=(255, 255, 255, 255),
        outline=(203, 213, 225, 255),
        width=2,
    )
    canvas.paste(qr_img, (895, 268), qr_img)
    draw.text((898, 502), "QR VERIFICATION SEAL", fill=navy, font=font_badge)
    draw.text((922, 526), f"SEAL: {sig}", fill=(71, 85, 105, 255), font=font_small)

    draw.rounded_rectangle(
        [870, 580, 1140, 682],
        radius=10,
        fill=(241, 245, 249, 255),
        outline=(203, 213, 225, 255),
        width=1,
    )
    draw.text((890, 594), "Section 39 Sec-Beneficiary", fill=navy, font=font_badge)
    draw.text((890, 622), "7-Day Micro-Ledger Gate", fill=(71, 85, 105, 255), font=font_small)
    draw.text((890, 646), "IMPS / UPI Claim Setu Ready", fill=(71, 85, 105, 255), font=font_small)

    draw.rectangle([30, height - 90, width - 30, height - 30], fill=(241, 245, 249, 255))
    draw.text(
        (60, height - 72),
        "SBI Life Sachet Kavach Sandbox • Strictly Term Life (Death) & 100% Permanent Total Disability (PTD) Coverage",
        fill=(71, 85, 105, 255),
        font=font_small,
    )
    draw.text(
        (60, height - 50),
        f"Verify authenticity via /api/coi/verify?rider_id={rider_id}&sig={sig}",
        fill=(100, 116, 139, 255),
        font=font_small,
    )

    output = io.BytesIO()
    canvas.convert("RGB").save(output, format="PDF", resolution=150.0)
    return output.getvalue()


def generate_sample_nominee_kyc(rider: dict[str, Any]) -> bytes:
    """Render a 1000x650 watermarked Demo Sample Nominee Aadhaar/KYC specimen PNG."""
    width, height = 1000, 650
    rider_id = str(rider.get("id") or "RIDER-101").strip()
    rider_name = str(rider.get("name") or "Ramesh Kumar").strip()
    nominee_name = str(rider.get("nominee_name") or "Sunita Devi").strip()
    nominee_relation = str(rider.get("nominee_relation") or "Wife").strip()
    kyc_id = f"KYC-SBISK-{rider_id}"

    navy = (15, 30, 70, 255)
    teal = (13, 148, 136, 255)

    canvas = Image.new("RGBA", (width, height), (248, 250, 252, 255))
    draw = ImageDraw.Draw(canvas)

    draw.rectangle([18, 18, width - 18, height - 18], outline=navy, width=4)
    draw.rectangle([28, 28, width - 28, height - 28], outline=teal, width=2)
    draw.rectangle([28, 28, width - 28, 134], fill=navy)
    draw.rectangle([28, 128, width - 28, 134], fill=teal)

    header_title = "NOMINEE SECTION 39 AADHAAR / e-KYC SPECIMEN • DEMO SAMPLE"
    header_subtitle = "SBI Life Sachet Kavach — Claim Setu Dual-Document Identity Verification"
    font_title = _fit_bold_font(draw, header_title, max_width=width - 112, start_size=24, min_size=15)
    font_subtitle = _load_font(15, bold=False)
    font_badge = _load_font(14, bold=True)
    font_label = _load_font(16, bold=True)
    font_value = _load_font(18, bold=False)
    font_small = _load_font(13, bold=False)

    draw.text((56, 46), header_title, fill=(255, 255, 255, 255), font=font_title)
    draw.text((56, 86), header_subtitle, fill=(203, 213, 225, 255), font=font_subtitle)

    draw.rounded_rectangle(
        [56, 154, 480, 190],
        radius=6,
        fill=(204, 251, 241, 255),
        outline=teal,
        width=2,
    )
    draw.text((72, 162), "DEMO SAMPLE NOMINEE KYC DOCUMENT", fill=(17, 94, 89, 255), font=font_badge)

    fields = [
        ("KYC Reference ID:", kyc_id),
        ("Nominee Full Name:", nominee_name),
        ("Section 39 Relation:", nominee_relation),
        ("Linked Policyholder:", f"{rider_name} ({rider_id})"),
        ("Masked Demo ID:", "XXXX-XXXX-4821 (Demo Sandbox Only)"),
        ("Claim Eligibility:", "Term Life Death & 100% PTD Beneficiary KYC"),
    ]
    y_pos = 220
    for label, value in fields:
        draw.text((58, y_pos), label, fill=(71, 85, 105, 255), font=font_label)
        draw.text((290, y_pos - 1), value, fill=(15, 23, 42, 255), font=font_value)
        draw.line([(56, y_pos + 32), (710, y_pos + 32)], fill=(226, 232, 240, 255), width=1)
        y_pos += 50

    qr_payload = {
        "issuer": "SBI Life Sachet Kavach Demo e-KYC",
        "doc_type": "NOMINEE_KYC",
        "kyc_id": kyc_id,
        "rider_id": rider_id,
        "nominee_name": nominee_name,
        "nominee_relation": nominee_relation,
        "policyholder_name": rider_name,
        "watermark": "DEMO SAMPLE DOCUMENT",
    }
    qr = qrcode.QRCode(version=2, box_size=5, border=2)
    qr.add_data(json.dumps(qr_payload, separators=(",", ":")))
    qr.make(fit=True)
    qr_img = qr.make_image(fill_color="#0F1E46", back_color="#FFFFFF").convert("RGBA").resize((185, 185))

    draw.rounded_rectangle(
        [745, 205, 950, 455],
        radius=10,
        fill=(255, 255, 255, 255),
        outline=(203, 213, 225, 255),
        width=2,
    )
    canvas.paste(qr_img, (755, 215), qr_img)
    draw.text((766, 410), "KYC QR VERIFICATION", fill=navy, font=font_badge)
    draw.text((776, 430), "DEMO SPECIMEN ONLY", fill=(100, 116, 139, 255), font=font_small)

    draw.rectangle([28, height - 76, width - 28, height - 28], fill=(241, 245, 249, 255))
    draw.text(
        (56, height - 58),
        "Issued in SBI Life Sachet Kavach Sandbox for Nominee Section 39 Cross-Check • Not a real Aadhaar",
        fill=(71, 85, 105, 255),
        font=font_small,
    )

    watermark_layer = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    wm_draw = ImageDraw.Draw(watermark_layer)
    wm_font = _load_font(42, bold=True)
    wm_draw.text((130, 305), "DEMO SAMPLE KYC SPECIMEN", fill=(220, 38, 38, 42), font=wm_font)
    canvas = Image.alpha_composite(canvas, watermark_layer).convert("RGB")

    png_meta = PngImagePlugin.PngInfo()
    for key, val in {
        "sachet_doc_type": "NOMINEE_KYC",
        "sachet_kyc_doc": "true",
        "sachet_kyc_id": kyc_id,
        "sachet_rider_id": rider_id,
        "sachet_nominee_name": nominee_name,
        "sachet_nominee_relation": nominee_relation,
        "sachet_policyholder_name": rider_name,
        "sachet_name": nominee_name,
    }.items():
        png_meta.add_text(key, val)

    output = io.BytesIO()
    canvas.save(output, format="PNG", pnginfo=png_meta)
    return output.getvalue()
