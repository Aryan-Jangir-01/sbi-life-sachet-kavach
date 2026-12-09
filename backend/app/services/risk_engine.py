"""Dynamic shift risk scoring and micro-term cover pricing for SBI Life Sachet Kavach.

Provides actuarial Term Life & Permanent Total Disability (PTD) shift risk
scoring powered by scikit-learn GradientBoostingClassifier and live Open-Meteo
weather telemetry.
"""

from __future__ import annotations

import time
from typing import Any

import httpx
import numpy as np
from sklearn.ensemble import GradientBoostingClassifier

OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast"

CITY_HUBS: dict[str, tuple[float, float]] = {
    "Bengaluru": (12.9716, 77.5946),
    "Mumbai": (19.0760, 72.8777),
    "Delhi": (28.6139, 77.2090),
    "Jaipur": (26.9124, 75.7873),
}

FEATURE_NAMES: tuple[str, ...] = (
    "hour_of_day",
    "is_late_night",
    "precipitation_mm",
    "wind_speed_kmh",
    "weather_severity",
    "shift_duration_hrs",
    "weekly_earnings",
)


def _safe_float(value: Any, default: float) -> float:
    if value is None:
        return default
    try:
        return float(value)
    except (TypeError, ValueError):
        return default


def _compute_weather_severity(precipitation_mm: Any, wind_speed_kmh: Any) -> Any:
    """Compute normalized weather severity (0..1) for scalar or vectorized inputs."""
    precip = np.maximum(0.0, precipitation_mm)
    wind = np.maximum(0.0, wind_speed_kmh)
    return np.clip((precip / 25.0) * 0.7 + (np.maximum(0.0, wind - 10.0) / 40.0) * 0.3, 0.0, 1.0)


def _build_actuarial_training_data(
    *, random_state: int = 42, n_samples: int = 480
) -> tuple[np.ndarray, np.ndarray]:
    """Generate deterministic gig-shift actuarial training samples for Term Life & PTD exposure."""
    rng = np.random.default_rng(random_state)

    hour_of_day = rng.integers(0, 24, size=n_samples).astype(float)
    is_late_night = ((hour_of_day >= 21) | (hour_of_day <= 5)).astype(float)

    rain_mask = rng.random(n_samples) < 0.40
    precipitation_mm = np.where(
        rain_mask,
        rng.uniform(2.0, 35.0, size=n_samples),
        rng.uniform(0.0, 0.8, size=n_samples),
    )
    wind_speed_kmh = np.where(
        rain_mask,
        rng.uniform(16.0, 48.0, size=n_samples),
        rng.uniform(4.0, 16.0, size=n_samples),
    )
    weather_severity = _compute_weather_severity(precipitation_mm, wind_speed_kmh)
    shift_duration_hrs = rng.uniform(2.0, 12.0, size=n_samples)
    weekly_earnings = rng.uniform(1800.0, 9500.0, size=n_samples)

    features = np.column_stack(
        [
            hour_of_day,
            is_late_night,
            precipitation_mm,
            wind_speed_kmh,
            weather_severity,
            shift_duration_hrs,
            weekly_earnings,
        ]
    )

    # Actuarial log-odds for elevated mortality & permanent total disability shift hazard.
    logit = (
        -3.1
        + 2.5 * is_late_night
        + 0.15 * precipitation_mm
        + 0.04 * np.maximum(0.0, wind_speed_kmh - 15.0)
        + 2.0 * weather_severity
        + 0.16 * np.maximum(0.0, shift_duration_hrs - 6.0)
        + 0.00004 * np.maximum(0.0, weekly_earnings - 5000.0)
    )
    probabilities = 1.0 / (1.0 + np.exp(-logit))
    labels = rng.binomial(1, probabilities).astype(int)
    return features, labels


class ShiftRiskEngine:
    """Deterministic GradientBoostingClassifier scoring gig-shift Term Life & PTD exposure."""

    model_name = "GradientBoostingClassifier"
    feature_names = FEATURE_NAMES

    def __init__(self, random_state: int = 42) -> None:
        started = time.perf_counter()
        X_train, y_train = _build_actuarial_training_data(random_state=random_state)
        self.classifier = GradientBoostingClassifier(
            n_estimators=40,
            max_depth=3,
            learning_rate=0.1,
            random_state=random_state,
        )
        self.classifier.fit(X_train, y_train)
        self.train_duration_ms = round((time.perf_counter() - started) * 1000.0, 2)

    @staticmethod
    def compute_weather_severity(precipitation_mm: float, wind_speed_kmh: float) -> float:
        return float(_compute_weather_severity(float(precipitation_mm), float(wind_speed_kmh)))

    def predict_risk(
        self,
        *,
        hour_of_day: float,
        is_late_night: bool | int,
        precipitation_mm: float,
        wind_speed_kmh: float,
        weather_severity: float | None = None,
        shift_duration_hrs: float = 5.0,
        weekly_earnings: float = 4200.0,
    ) -> float:
        """Predict probability (0..1) of elevated Term Life & PTD shift exposure."""
        precip = max(0.0, float(precipitation_mm))
        wind = max(0.0, float(wind_speed_kmh))
        severity = (
            float(np.clip(weather_severity, 0.0, 1.0))
            if weather_severity is not None
            else self.compute_weather_severity(precip, wind)
        )
        sample = np.array(
            [
                [
                    float(int(hour_of_day) % 24),
                    float(1 if is_late_night else 0),
                    precip,
                    wind,
                    severity,
                    max(0.5, float(shift_duration_hrs)),
                    max(0.0, float(weekly_earnings)),
                ]
            ],
            dtype=float,
        )
        prob = float(self.classifier.predict_proba(sample)[0, 1])
        return round(float(np.clip(prob, 0.0, 1.0)), 4)


risk_engine = ShiftRiskEngine()


def calculate_dynamic_cover(
    is_rain_or_night: bool,
    *,
    hour_of_day: int | None = None,
    precipitation_mm: float | None = None,
    wind_speed_kmh: float | None = None,
    weather_severity: float | None = None,
    shift_duration_hrs: float | None = None,
    weekly_earnings: float = 4200.0,
) -> dict[str, Any]:
    """Calculate micro-premium deduction, Term Life & PTD cover, and ML risk score."""
    precip = (
        float(precipitation_mm)
        if precipitation_mm is not None
        else (18.5 if is_rain_or_night else 0.0)
    )
    wind = (
        float(wind_speed_kmh)
        if wind_speed_kmh is not None
        else (34.0 if is_rain_or_night else 10.2)
    )
    hour = int(hour_of_day) if hour_of_day is not None else (23 if is_rain_or_night else 14)
    is_late_night = bool(is_rain_or_night or hour >= 21 or hour <= 5)
    duration = (
        float(shift_duration_hrs)
        if shift_duration_hrs is not None
        else (8.0 if is_rain_or_night else 5.0)
    )

    risk_score = risk_engine.predict_risk(
        hour_of_day=hour,
        is_late_night=is_late_night,
        precipitation_mm=precip,
        wind_speed_kmh=wind,
        weather_severity=weather_severity,
        shift_duration_hrs=duration,
        weekly_earnings=weekly_earnings,
    )

    if is_rain_or_night:
        return {
            "deduction": 4,
            "risk_level": "HIGH RISK (Night/Rain 2X Boost)",
            "cover_granted": 600000,  # Rs 6 Lakh Term Life & PTD Cover
            "risk_score": risk_score,
            "ml_model": risk_engine.model_name,
        }
    return {
        "deduction": 2,
        "risk_level": "NORMAL SHIFT",
        "cover_granted": 300000,  # Rs 3 Lakh Term Life & PTD Cover
        "risk_score": risk_score,
        "ml_model": risk_engine.model_name,
    }


async def fetch_weather_snapshot(
    city: str = "Bengaluru",
    lat: float | None = None,
    lon: float | None = None,
    is_rain_or_night: bool = False,
    *,
    shift_duration_hrs: float | None = None,
    weekly_earnings: float = 4200.0,
) -> dict[str, Any]:
    """Fetch live Open-Meteo telemetry with 2.5s timeout fallback and ML shift risk prediction."""
    resolved_city = (city or "").strip() or "Bengaluru"

    if is_rain_or_night:
        temp = 21.4
        precip = 18.5
        wind = 34.0
        condition = "Heavy Rain & Late Night Shift (Simulated Surge)"
        source = "simulated-night-rain"
    else:
        default_lat, default_lon = CITY_HUBS.get(resolved_city, CITY_HUBS["Bengaluru"])
        use_lat = lat if lat is not None else default_lat
        use_lon = lon if lon is not None else default_lon

        temp = 27.2
        precip = 0.0
        wind = 10.2
        condition = "Clear Day Shift"
        source = "weather-fallback"

        try:
            async with httpx.AsyncClient(timeout=2.5) as client:
                resp = await client.get(
                    OPEN_METEO_URL,
                    params={
                        "latitude": use_lat,
                        "longitude": use_lon,
                        "current": "temperature_2m,precipitation,wind_speed_10m",
                    },
                )
                resp.raise_for_status()
                current = resp.json().get("current") or {}
                precip = _safe_float(current.get("precipitation"), 0.0)
                temp = _safe_float(current.get("temperature_2m"), 27.0)
                wind = _safe_float(current.get("wind_speed_10m"), 9.5)
                condition = "Rain Showers" if precip >= 2.0 else "Clear Day Shift"
                source = "open-meteo"
        except Exception:
            pass

    risk = calculate_dynamic_cover(
        is_rain_or_night=is_rain_or_night,
        precipitation_mm=precip,
        wind_speed_kmh=wind,
        shift_duration_hrs=shift_duration_hrs,
        weekly_earnings=weekly_earnings,
    )

    return {
        "city": resolved_city,
        "weather_condition": condition,
        "temperature_c": round(temp, 1),
        "precipitation_mm": round(precip, 1),
        "wind_speed_kmh": round(wind, 1),
        "source": source,
        **risk,
    }
