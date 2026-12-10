-- SBI Life Sachet Kavach — Supabase PostgreSQL Schema
-- Pay-As-You-Earn Micro Term-Life Protection (IdeationX 3.0)

-- 1. Gig Workers (Policyholders)
CREATE TABLE IF NOT EXISTS riders (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  age INT NOT NULL,
  nominee_name TEXT NOT NULL,
  nominee_relation TEXT NOT NULL,
  total_earnings NUMERIC DEFAULT 0,
  total_premium_paid NUMERIC DEFAULT 0,
  active_cover NUMERIC DEFAULT 200000,
  policy_status TEXT DEFAULT 'ACTIVE',
  rides_completed INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Pay-As-You-Earn Micro-Deduction Ledger
CREATE TABLE IF NOT EXISTS micro_transactions (
  id TEXT PRIMARY KEY,
  rider_id TEXT REFERENCES riders(id) ON DELETE CASCADE,
  ride_earning NUMERIC NOT NULL,
  premium_deducted NUMERIC NOT NULL,
  risk_level TEXT NOT NULL,
  cover_granted NUMERIC NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. Nominee & Policyholder Claim Setu Records
CREATE TABLE IF NOT EXISTS claims (
  id TEXT PRIMARY KEY,
  rider_id TEXT REFERENCES riders(id) ON DELETE CASCADE,
  rider_name TEXT NOT NULL,
  nominee_name TEXT NOT NULL,
  claim_type TEXT NOT NULL DEFAULT 'DEATH',
  incident_date TEXT,
  beneficiary_name TEXT,
  upi_reference TEXT,
  payout_amount NUMERIC NOT NULL,
  ai_verification TEXT NOT NULL,
  status TEXT DEFAULT 'APPROVED FOR INSTANT PAYOUT',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE claims ADD COLUMN IF NOT EXISTS claim_type TEXT NOT NULL DEFAULT 'DEATH';
ALTER TABLE claims ADD COLUMN IF NOT EXISTS incident_date TEXT;
ALTER TABLE claims ADD COLUMN IF NOT EXISTS beneficiary_name TEXT;
ALTER TABLE claims ADD COLUMN IF NOT EXISTS upi_reference TEXT;

CREATE INDEX IF NOT EXISTS idx_micro_tx_rider_created ON micro_transactions (rider_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_claims_rider_created ON claims (rider_id, created_at DESC);
