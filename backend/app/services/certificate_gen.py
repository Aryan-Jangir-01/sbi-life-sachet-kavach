"""Watermarked Demo Sample Mortality & 100% PTD Certificate generator using Pillow and qrcode."""

from __future__ import annotations

import io
import json
from datetime import date, timedelta
from pathlib import Path
from typing import Any

import qrcode
from PIL import Image, ImageDraw, ImageFont, PngImagePlugin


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
