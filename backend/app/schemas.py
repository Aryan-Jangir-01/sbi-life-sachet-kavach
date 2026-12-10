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
