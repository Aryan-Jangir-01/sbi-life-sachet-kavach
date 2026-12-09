# SBI Life Sachet Kavach — GSD Architecture Plan

## Product Vision (IdeationX 3.0 — Insurance for All by 2047)
**SBI Life Sachet Kavach** is a Pay-As-You-Earn **Micro Term-Life & Permanent Total Disability Protection** platform for India's gig delivery workers.

> **Strict Regulatory & IdeationX 3.0 Compliance Rule:**
> Strictly **Term Life Insurance (Death & Permanent Total Disability Protection)** only. Zero General Insurance concepts anywhere.

## Database (`supabase/schema.sql` & `supabase/seed.sql`)
- `riders`: `id`, `name`, `age`, `nominee_name`, `nominee_relation`, `total_earnings`, `total_premium_paid`, `active_cover` (default `200000`), `policy_status`, `rides_completed`, `created_at`
- `micro_transactions`: `id`, `rider_id`, `ride_earning`, `premium_deducted`, `risk_level`, `cover_granted`, `created_at`
- `claims`: `id`, `rider_id`, `rider_name`, `nominee_name`, `payout_amount`, `ai_verification`, `status`, `created_at`

## Backend API (`backend/app/main.py`)
- `GET /api/health`: returns DB & Gemini connection status
- `POST /api/onboard-voice`: extracts `{ name, age, nominee_name, nominee_relation }` via Gemini 2.5 Flash or multilingual fallback -> creates `RIDER-XXXXXX` (`active_cover = 200000`)
- `POST /api/complete-ride`: `calculate_dynamic_cover(is_rain_or_night)` -> `₹2 → ₹3,00,000` (Normal) or `₹4 → ₹6,00,000` (High Risk 2X Boost)
- `POST /api/verify-claim`: validates optional `document` upload via Gemini Vision / PIL fallback + rider active cover -> creates claim
- `GET /api/dashboard`: returns `{ riders, transactions, claims, summary }`
- `GET /api/sample-certificate`, `GET /api/weather-preview`, `GET /api/riders/{rider_id}/transactions`

## Frontend (`frontend/src/`)
- `lib/api.js`, `components/Navbar.jsx`, `components/VoiceOnboard.jsx`, `components/RiderApp.jsx`, `components/LeafletRiskMap.jsx`, `components/ClaimSetu.jsx`, `components/AdminBoard.jsx`, `App.jsx`
