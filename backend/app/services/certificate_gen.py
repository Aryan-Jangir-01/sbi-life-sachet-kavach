"""Watermarked Demo Sample Mortality Certificate generator using Pillow and qrcode."""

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

    width, height = 1000, 700
    canvas = Image.new("RGBA", (width, height), (248, 250, 252, 255))
    draw = ImageDraw.Draw(canvas)

    draw.rectangle([18, 18, width - 18, height - 18], outline=(15, 30, 70, 255), width=4)
    draw.rectangle([28, 28, width - 28, height - 28], outline=(217, 119, 6, 255), width=2)

    draw.rectangle([28, 28, width - 28, 138], fill=(15, 30, 70, 255))
    draw.rectangle([28, 132, width - 28, 138], fill=(217, 119, 6, 255))

    font_title = _load_font(26, bold=True)
    font_subtitle = _load_font(16, bold=False)
    font_badge = _load_font(14, bold=True)
    font_label = _load_font(16, bold=True)
    font_value = _load_font(18, bold=False)
    font_small = _load_font(13, bold=False)

    draw.text(
        (56, 46),
        "MUNICIPAL REGISTRAR OF BIRTHS & DEATHS • DEMO SAMPLE",
        fill=(255, 255, 255, 255),
        font=font_title,
    )
    draw.text(
        (56, 86),
        "SBI Life Sachet Kavach — Pay-As-You-Earn Micro Term-Life Claim Specimen",
        fill=(203, 213, 225, 255),
        font=font_subtitle,
    )

    draw.rounded_rectangle(
        [56, 158, 430, 194],
        radius=6,
        fill=(254, 243, 199, 255),
        outline=(217, 119, 6, 255),
        width=2,
    )
    draw.text(
        (72, 166),
        "DEMO SAMPLE MORTALITY CERTIFICATE",
        fill=(146, 64, 14, 255),
        font=font_badge,
    )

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

    y_pos = 222
    for label, value in fields:
        draw.text((58, y_pos), label, fill=(71, 85, 105, 255), font=font_label)
        draw.text((295, y_pos - 1), value, fill=(15, 23, 42, 255), font=font_value)
        draw.line([(56, y_pos + 32), (710, y_pos + 32)], fill=(226, 232, 240, 255), width=1)
        y_pos += 48

    qr_payload = json.dumps(
        {
            "issuer": "SBI Life Sachet Kavach Demo",
            "cert_id": cert_id,
            "rider_id": rider_id,
            "name": rider_name,
            "date_of_death": resolved_dod,
            "watermark": "DEMO SAMPLE DOCUMENT",
        },
        separators=(",", ":"),
    )
    qr = qrcode.QRCode(version=2, box_size=5, border=2)
    qr.add_data(qr_payload)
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
    png_meta.add_text("sachet_name", rider_name)
    png_meta.add_text("sachet_cert_id", cert_id)
    png_meta.add_text("sachet_dod", resolved_dod)
    png_meta.add_text("sachet_rider_id", rider_id)

    output = io.BytesIO()
    canvas.save(output, format="PNG", pnginfo=png_meta)
    return output.getvalue()
