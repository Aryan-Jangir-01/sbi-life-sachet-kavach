-- SBI Life Sachet Kavach — Demo Seed Data (Supabase SQL Editor)

INSERT INTO riders (id, name, age, nominee_name, nominee_relation, total_earnings, total_premium_paid, active_cover, rides_completed)
VALUES ('RIDER-101', 'Ramesh Kumar', 27, 'Sunita Devi', 'Wife', 450, 18, 300000, 6)
ON CONFLICT (id) DO NOTHING;

INSERT INTO micro_transactions (id, rider_id, ride_earning, premium_deducted, risk_level, cover_granted)
VALUES ('TXN-1001', 'RIDER-101', 75, 3, 'NORMAL SHIFT', 300000)
ON CONFLICT (id) DO NOTHING;
