"""Actuarial portfolio analytics and stress-test simulator for SBI Life Sachet Kavach.

Models Term Life Insurance (Mortality + 100% Permanent Total Disability / PTD)
micro-premium pools, 30-day reserve adequacy, and 70% stop-loss reinsurance
protection across normal (Rs 2 -> Rs 3L) and high-risk (Rs 4 -> Rs 6L) shifts.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

NORMAL_SHIFT_PREMIUM = 2.0
NORMAL_SHIFT_COVER = 300_000
HIGH_RISK_SHIFT_PREMIUM = 4.0
HIGH_RISK_SHIFT_COVER = 600_000

REINSURANCE_STOP_LOSS_SHARE = 0.70
RESERVE_ATTACHMENT_RATIO = 0.75
OPERATIONAL_EXPENSE_RATIO = 0.10
BASELINE_MONTHLY_INCIDENCE_BPS = 2.5


def _parse_iso_datetime(value: Any) -> datetime | None:
    raw = str(value or "").strip()
    if not raw:
        return None
    try:
        parsed = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=timezone.utc)
        return parsed.astimezone(timezone.utc)
    except ValueError:
        return None


def _classify_sustainability(
    solvency_ratio: float,
    *,
    has_activity: bool = True,
) -> str:
    if not has_activity:
        return "MONITOR"
    if solvency_ratio >= 1.50:
        return "SURPLUS"
    if solvency_ratio >= 1.05:
        return "BALANCED"
    return "MONITOR"


def _compute_daily_micro_pool(
    riders: list[dict[str, Any]],
    transactions: list[dict[str, Any]],
) -> float:
    if transactions:
        now_utc = datetime.now(timezone.utc)
        cutoff_24h = now_utc - timedelta(hours=24)
        parsed_pairs = [
            (_parse_iso_datetime(txn.get("created_at")), float(txn.get("premium_deducted") or 0.0))
            for txn in transactions
        ]
        dated_pairs = [(dt, prem) for dt, prem in parsed_pairs if dt is not None]
        if not dated_pairs:
            return round(sum(prem for _, prem in parsed_pairs), 2)

        recent_24h_sum = sum(
            prem for dt, prem in parsed_pairs if dt is None or dt >= cutoff_24h
        )
        if recent_24h_sum > 0.0:
            return round(recent_24h_sum, 2)

        earliest = min(dt for dt, _ in dated_pairs)
        latest = max(dt for dt, _ in dated_pairs)
        span_days = max(1.0, (latest - earliest).total_seconds() / 86400.0)
        total_txn_premiums = sum(prem for _, prem in parsed_pairs)
        return round(total_txn_premiums / span_days, 2)

    return round(sum(float(r.get("total_premium_paid") or 0.0) for r in riders), 2)


def compute_actuarial_summary(
    riders: list[dict[str, Any]],
    transactions: list[dict[str, Any]],
    claims: list[dict[str, Any]],
) -> dict[str, Any]:
    """Compute live Term Life & 100% PTD actuarial metrics from ledger records."""
    rider_rows = riders or []
    txn_rows = transactions or []
    claim_rows = claims or []

    active_rider_rows = [
        r for r in rider_rows if str(r.get("policy_status") or "ACTIVE").strip().upper() == "ACTIVE"
    ]
    settled_rider_rows = [
        r for r in rider_rows if str(r.get("policy_status") or "").strip().upper() == "CLAIM_SETTLED"
    ]

    active_policies = len(active_rider_rows)
    settled_policies = len(settled_rider_rows)
    total_riders = len(rider_rows)

    total_sum_assured_exposure = int(
        sum(max(0, int(float(r.get("active_cover") or 0))) for r in rider_rows)
    )
    active_cover_exposure = int(
        sum(max(0, int(float(r.get("active_cover") or 0))) for r in active_rider_rows)
    )

    txn_count = len(txn_rows)
    if txn_count > 0:
        high_risk_count = sum(
            1 for t in txn_rows if "HIGH" in str(t.get("risk_level") or "").upper()
        )
        high_risk_shift_pct = round((high_risk_count / txn_count) * 100.0, 2)
        avg_premium_per_ride = round(
            sum(float(t.get("premium_deducted") or 0.0) for t in txn_rows) / txn_count, 2
        )
        avg_earning_per_ride = round(
            sum(float(t.get("ride_earning") or 0.0) for t in txn_rows) / txn_count, 2
        )
    else:
        total_rides_completed = sum(
            max(0, int(float(r.get("rides_completed") or 0))) for r in rider_rows
        )
        high_risk_shift_pct = 0.0
        avg_premium_per_ride = (
            round(
                sum(float(r.get("total_premium_paid") or 0.0) for r in rider_rows)
                / total_rides_completed,
                2,
            )
            if total_rides_completed > 0
            else 0.0
        )
        avg_earning_per_ride = (
            round(
                sum(float(r.get("total_earnings") or 0.0) for r in rider_rows)
                / total_rides_completed,
                2,
            )
            if total_rides_completed > 0
            else 0.0
        )

    daily_micro_premium_pool = _compute_daily_micro_pool(rider_rows, txn_rows)
    annualized_run_rate = round(daily_micro_premium_pool * 365.0, 2)

    risk_multiplier = 1.0 + 0.5 * (high_risk_shift_pct / 100.0)
    expected_monthly_mortality_ptd_reserve = round(
        active_cover_exposure * (BASELINE_MONTHLY_INCIDENCE_BPS / 10_000.0) * risk_multiplier,
        2,
    )

    monthly_pool = daily_micro_premium_pool * 30.0
    reinsurance_stop_loss_cover = round(
        REINSURANCE_STOP_LOSS_SHARE * max(0.0, active_cover_exposure - monthly_pool),
        2,
    )

    approved_claim_outflow = sum(
        float(c.get("payout_amount") or 0.0)
        for c in claim_rows
        if "APPROVED" in str(c.get("status") or "").upper()
    )
    net_amortized_claim_load = (
        approved_claim_outflow * (1.0 - REINSURANCE_STOP_LOSS_SHARE)
    ) / 12.0
    ops_expense = monthly_pool * OPERATIONAL_EXPENSE_RATIO
    monthly_obligation = (
        expected_monthly_mortality_ptd_reserve + ops_expense + net_amortized_claim_load
    )

    if monthly_pool <= 0.0:
        combined_solvency_ratio = 0.0
    elif monthly_obligation <= 0.0:
        combined_solvency_ratio = 10.0
    else:
        combined_solvency_ratio = round(monthly_pool / monthly_obligation, 2)

    sustainability_status = _classify_sustainability(
        combined_solvency_ratio,
        has_activity=(monthly_pool > 0.0 or active_cover_exposure > 0),
    )

    return {
        "active_policies": active_policies,
        "settled_policies": settled_policies,
        "total_riders": total_riders,
        "daily_micro_premium_pool": daily_micro_premium_pool,
        "annualized_run_rate": annualized_run_rate,
        "total_sum_assured_exposure": total_sum_assured_exposure,
        "active_cover_exposure": active_cover_exposure,
        "expected_monthly_mortality_ptd_reserve": expected_monthly_mortality_ptd_reserve,
        "reinsurance_stop_loss_cover": reinsurance_stop_loss_cover,
        "combined_solvency_ratio": combined_solvency_ratio,
        "sustainability_status": sustainability_status,
        "high_risk_shift_pct": high_risk_shift_pct,
        "avg_premium_per_ride": avg_premium_per_ride,
        "avg_earning_per_ride": avg_earning_per_ride,
    }


def simulate_stress_test(
    active_riders: int,
    avg_daily_rides: int | float,
    high_risk_share: float,
    claim_incidence_bps: float,
) -> dict[str, Any]:
    """Run 30-day Term Life & 100% PTD stress simulation with 70% stop-loss treaty."""
    riders_count = max(0, int(active_riders))
    daily_rides_float = max(0.0, float(avg_daily_rides))
    daily_rides_input: int | float = (
        int(daily_rides_float) if daily_rides_float.is_integer() else round(daily_rides_float, 2)
    )
    hr_share = max(0.0, min(1.0, float(high_risk_share)))
    incidence_bps = max(0.0, float(claim_incidence_bps))
    normal_share = 1.0 - hr_share

    blended_premium_per_ride = (
        NORMAL_SHIFT_PREMIUM * normal_share + HIGH_RISK_SHIFT_PREMIUM * hr_share
    )
    weighted_cover_per_rider = (
        NORMAL_SHIFT_COVER * normal_share + HIGH_RISK_SHIFT_COVER * hr_share
    )

    daily_premium_pool = round(
        riders_count * daily_rides_float * blended_premium_per_ride, 2
    )
    monthly_premium_pool = round(daily_premium_pool * 30.0, 2)
    annualized_premium_pool = round(daily_premium_pool * 365.0, 2)
    total_exposure_crore = round(
        (riders_count * weighted_cover_per_rider) / 10_000_000.0, 2
    )

    raw_expected_claims = riders_count * (incidence_bps / 10_000.0)
    expected_monthly_claims_count = round(raw_expected_claims, 2)
    expected_monthly_claim_outflow = round(
        raw_expected_claims * weighted_cover_per_rider, 2
    )

    retention_attachment = monthly_premium_pool * RESERVE_ATTACHMENT_RATIO
    excess_tail_risk = max(0.0, expected_monthly_claim_outflow - retention_attachment)
    reinsurance_buffer = round(REINSURANCE_STOP_LOSS_SHARE * excess_tail_risk, 2)

    net_retained_claims = max(0.0, expected_monthly_claim_outflow - reinsurance_buffer)
    ops_expense = monthly_premium_pool * OPERATIONAL_EXPENSE_RATIO
    operational_margin = round(
        monthly_premium_pool - net_retained_claims - ops_expense, 2
    )

    monthly_liability = net_retained_claims + ops_expense
    if monthly_premium_pool <= 0.0:
        solvency_ratio = 0.0
    elif monthly_liability <= 0.0:
        solvency_ratio = 10.0
    else:
        solvency_ratio = round(monthly_premium_pool / monthly_liability, 2)

    sustainability_status = _classify_sustainability(
        solvency_ratio,
        has_activity=(monthly_premium_pool > 0.0),
    )

    return {
        "inputs": {
            "active_riders": riders_count,
            "avg_daily_rides": daily_rides_input,
            "high_risk_share": round(hr_share, 4),
            "claim_incidence_bps": round(incidence_bps, 2),
        },
        "daily_premium_pool": daily_premium_pool,
        "monthly_premium_pool": monthly_premium_pool,
        "annualized_premium_pool": annualized_premium_pool,
        "total_exposure_crore": total_exposure_crore,
        "expected_monthly_claims_count": expected_monthly_claims_count,
        "expected_monthly_claim_outflow": expected_monthly_claim_outflow,
        "reinsurance_buffer": reinsurance_buffer,
        "operational_margin": operational_margin,
        "solvency_ratio": solvency_ratio,
        "sustainability_status": sustainability_status,
    }
