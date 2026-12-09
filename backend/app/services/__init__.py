"""Service layer for SBI Life Sachet Kavach."""

from .ai_service import extract_rider_from_voice, verify_claim_document
from .certificate_gen import generate_sample_mortality_certificate
from .risk_engine import calculate_dynamic_cover, fetch_weather_snapshot

__all__ = [
    "calculate_dynamic_cover",
    "extract_rider_from_voice",
    "fetch_weather_snapshot",
    "generate_sample_mortality_certificate",
    "verify_claim_document",
]
