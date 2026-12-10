"""Pydantic schemas for SBI Life Sachet Kavach API."""

from __future__ import annotations

from pydantic import BaseModel, Field


class VoiceOnboardRequest(BaseModel):
    transcript: str = Field(..., min_length=2, max_length=2000)
    language: str = Field(default="hi-IN", max_length=32)


class RideCompleteRequest(BaseModel):
    rider_id: str = Field(..., min_length=1, max_length=80)
    ride_earning: float = Field(default=70.0, gt=0.0, le=10000.0)
    is_rain_or_night: bool = Field(default=False)
    lat: float | None = Field(default=None, ge=-90.0, le=90.0)
    lon: float | None = Field(default=None, ge=-180.0, le=180.0)
    city: str | None = Field(default=None, max_length=80)


class RiderOut(BaseModel):
    id: str
    name: str
    age: int
    nominee_name: str
    nominee_relation: str
    total_earnings: float
    total_premium_paid: float
    active_cover: int
    policy_status: str
    rides_completed: int
    created_at: str


class TransactionOut(BaseModel):
    id: str
    rider_id: str
    ride_earning: float
    premium_deducted: float
    risk_level: str
    cover_granted: int
    created_at: str


class ContinuityAuditOut(BaseModel):
    policy_is_active: bool
    has_paid_premium: bool
    trailing_7day_rides: int
    continuity_passed: bool
    reason: str


class UpiReceiptOut(BaseModel):
    upi_reference: str
    beneficiary_name: str
    beneficiary_role: str
    payout_amount: int
    claim_type: str
    settlement_rail: str
    settled_at: str
    upi_vpa: str | None = None


class ForensicReportOut(BaseModel):
    identity_match_score: int = Field(..., ge=0, le=100)
    document_integrity_score: int = Field(..., ge=0, le=100)
    kyc_cross_checked: bool
    tamper_flags: list[str] = Field(default_factory=list)
    penny_drop_verified: bool
    penny_drop_account_name: str | None = None
    upi_vpa: str | None = None
    forensic_summary: str | None = None
    kyc_engine: str | None = None


class ClaimOut(BaseModel):
    id: str
    rider_id: str
    rider_name: str
    nominee_name: str
    claim_type: str = "DEATH"
    incident_date: str | None = None
    beneficiary_name: str | None = None
    upi_reference: str | None = None
    payout_amount: int
    ai_verification: str
    status: str
    created_at: str


class ClaimResponse(BaseModel):
    claim: ClaimOut
    ai_engine: str
    ledger_active_rides: int
    continuity_audit: ContinuityAuditOut
    upi_receipt: UpiReceiptOut | None = None
    policy_status: str
    forensic_report: ForensicReportOut | None = None


class StressTestRequest(BaseModel):
    active_riders: int = Field(default=10000, ge=1, le=50_000_000)
    avg_daily_rides: int | float = Field(default=10, ge=1, le=100)
    high_risk_share: float = Field(default=0.35, ge=0.0, le=1.0)
    claim_incidence_bps: float = Field(default=12.0, ge=0.0, le=5000.0)


class WhatsAppSimRequest(BaseModel):
    rider_id: str = Field(..., min_length=1, max_length=80)
    action: str = Field(default="status", max_length=40)
    language: str = Field(default="hi-IN", max_length=32)
    is_rain_or_night: bool = Field(default=False)
    ride_earning: float = Field(default=75.0, gt=0.0, le=10000.0)
    message: str | None = Field(default=None, max_length=1000)


class ParseClaimVoiceRequest(BaseModel):
    transcript: str = Field(..., min_length=2, max_length=2000)
    language: str = Field(default="hi-IN", max_length=32)
