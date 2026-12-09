-- SBI Life GigSuraksha — Supabase PostgreSQL Schema
-- Aligned with IdeationX 3.0 (Strictly Term Life & Permanent Disability Micro-Insurance)

CREATE TABLE IF NOT EXISTS riders (
    id TEXT PRIMARY KEY,
    policy_id TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    age INTEGER NOT NULL CHECK (age >= 18 AND age <= 65),
    phone TEXT NOT NULL,
    nominee_name TEXT NOT NULL,
    nominee_relation TEXT NOT NULL,
    wallet_balance NUMERIC(12, 2) NOT NULL DEFAULT 500.00,
    active_cover_amount INTEGER NOT NULL DEFAULT 0,
    policy_status TEXT NOT NULL DEFAULT 'Onboarded',
    city TEXT NOT NULL DEFAULT 'Bengaluru',
    language TEXT NOT NULL DEFAULT 'hi-IN',
    partner_platform TEXT NOT NULL DEFAULT 'Zomato',
    last_risk_level TEXT NOT NULL DEFAULT 'Normal',
    cover_expires_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS micro_transactions (
    id TEXT PRIMARY KEY,
    rider_id TEXT NOT NULL REFERENCES riders(id) ON DELETE CASCADE,
    ride_earning NUMERIC(10, 2) NOT NULL,
    premium_deducted NUMERIC(10, 2) NOT NULL CHECK (premium_deducted >= 2 AND premium_deducted <= 5),
    risk_level TEXT NOT NULL CHECK (risk_level IN ('Normal', 'High')),
    cover_activated INTEGER NOT NULL,
    risk_score NUMERIC(5, 4) NOT NULL DEFAULT 0.25,
    weather_condition TEXT NOT NULL DEFAULT 'Clear',
    shift_type TEXT NOT NULL DEFAULT 'Day Shift',
    partner_source TEXT NOT NULL DEFAULT 'Zomato Webhook',
    timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS claims (
    id TEXT PRIMARY KEY,
    rider_id TEXT NOT NULL REFERENCES riders(id) ON DELETE CASCADE,
    document_url TEXT NOT NULL,
    ai_verification_summary TEXT NOT NULL,
    status TEXT NOT NULL,
    extracted_name TEXT,
    date_of_death TEXT,
    authenticity_score NUMERIC(5, 4) DEFAULT 0.0,
    active_7day_deductions INTEGER NOT NULL DEFAULT 0,
    payout_amount INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_micro_tx_rider_ts ON micro_transactions (rider_id, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_claims_rider_ts ON claims (rider_id, created_at DESC);
