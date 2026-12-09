# SBI Life GigSuraksha — GSD Architecture & Execution Plan

## Product Vision (IdeationX 3.0 — Insurance for All by 2047)
**SBI Life GigSuraksha** is an embedded, pay-per-ride **Micro-Term Life & Permanent Disability Insurance** platform built for India's gig delivery workforce (Zomato, Swiggy, Blinkit, Zepto).

> **Strict Regulatory & IdeationX 3.0 Compliance Rule:**
> Strictly **Term Life Insurance (Death & Permanent Total Disability Protection)** only. No General Insurance concepts (no vehicle/bike repair, minor fracture, or hospital OPD bills) anywhere in backend responses, ML labels, or frontend copy.

---

## Phase 1: Architecture & Shared Contracts

### 1.1 Database Schema (`supabase/schema.sql` + SQLite local mirror)
- **`riders`**: `id`, `policy_id`, `name`, `age`, `phone`, `nominee_name`, `nominee_relation`, `wallet_balance`, `active_cover_amount`, `policy_status`, `city`, `language`, `partner_platform`, `last_risk_level`, `cover_expires_at`, `created_at`
- **`micro_transactions`**: `id`, `rider_id`, `ride_earning`, `premium_deducted` (`₹2–₹5`), `risk_level` (`Normal` | `High`), `cover_activated`, `risk_score`, `weather_condition`, `shift_type`, `partner_source`, `timestamp`
- **`claims`**: `id`, `rider_id`, `document_url`, `ai_verification_summary`, `status`, `extracted_name`, `date_of_death`, `authenticity_score`, `active_7day_deductions`, `payout_amount`, `created_at`
- **Persistence Strategy**: Uses Supabase PostgREST (`SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`) when configured; automatically falls back to local SQLite (`backend/data/gigsuraksha.db`) seeded with realistic initial riders, 7-day micro-deduction ledger entries, and sample history so the app works immediately with zero external setup.

### 1.2 Backend FastAPI Endpoints (`backend/app/main.py`, port `8000`)
- `GET /health`: returns `{ status, service, storage_mode, ai_mode, ml_model }`
- `GET /riders`: returns all riders sorted by `created_at DESC`
- `GET /riders/{rider_id}/ledger`: returns `{ rider, transactions, claims }`
- `POST /onboard-voice`: parses vernacular transcript via **Gemini 2.5 Flash** (`responseMimeType: "application/json"`) or local multilingual fallback -> extracts `{ name, age, nominee, relation }` -> creates rider & `digital_policy_id` (`SBIL-GIG-XXXX`)
- `POST /complete-ride`: fetches live weather from **Open-Meteo** (or applies `simulate_high_risk` override) -> runs **scikit-learn `GradientBoostingClassifier`** -> deducts `₹2–₹5` micro-premium -> activates `₹5,00,000` (Normal) or `₹10,00,000` (`2x`, High Risk) Term Life Cover -> updates wallet & ledger
- `GET /weather-preview`: returns current Open-Meteo telemetry for given `lat`, `lon`, and `simulate_high_risk`
- `POST /verify-claim`: accepts `multipart/form-data` (`rider_id`, `file`, optional `claimed_date_of_death`) -> verifies document via **Gemini 2.5 Flash Vision** (or `easyocr`/PIL local fallback) + checks last 7 days of `micro_transactions` + verifies policyholder name match -> updates `claims` with `"Verified – Ready for SBI Life Payout"` or `"Flagged – Manual Review Required"`
- `GET /sample-certificate`: generates a clearly watermarked sample mortality certificate PNG (`Pillow`) for the given `rider_id` for 1-click judge demos
- `GET /sbi-admin-stats`: returns live active policies, daily micro-premium pool, high-risk shift alerts, total sum assured, verified claims count, Zero-CAC partner webhook statuses, recent transactions, and recent claims

### 1.3 Frontend 3-Tab Command Center (`frontend/`, port `5173`)
1. **Tab 1 — Gig-Worker Partner App**: Mobile-first simulator frame + Live Leaflet OpenStreetMap & Open-Meteo Telemetry panel.
   - Vernacular Voice Onboarding (Web Speech API `SpeechRecognition` + `speechSynthesis` + sample Hindi/Tamil/English quick-fill pills)
   - `"Complete Delivery (+₹70)"` button with glowing green **"Active SBI Life Cover"** badge
   - `"Simulate Heavy Rain / Night Shift"` switch triggering 2x cover (`₹10,00,000`)
   - Digital Micro-Policy Certificate & 7-day micro-deduction ledger
2. **Tab 2 — Nominee Claim Setu**:
   - Drag-and-drop / file picker upload + 1-click **"Load Sample Death Certificate"** button
   - 3-stage animated AI verification pipeline (Document Extraction -> 7-Day Micro-Ledger Check -> Instant Payout Readiness)
3. **Tab 3 — SBI Life Insurer Dashboard**:
   - Live metrics cards (`Active Policies`, `Daily Micro-Premium Pool`, `High-Risk Alerts`, `Zero-CAC Partner API Status`)
   - Real-time micro-transaction stream, risk breakdown visualization, and claim audit feed

---

## Phase 2: Atomic Swarm Execution
1. **Backend Worker (`backend`)**: Owns `backend/` (`main.py`, `db.py`, `ai_services.py`, `risk_engine.py`, `certificate_gen.py`, `tests/test_api.py`, `requirements.txt`).
2. **Frontend Worker (`frontend`)**: Owns `frontend/` (Vite + React + TS + Tailwind + shadcn-style UI + Leaflet + Web Speech API + 3 tabs + production build check).
3. **Verification & CodeRabbit Gate Worker (`verifier`)**: Reviews all backend & frontend code for bugs/security/domain compliance, runs pytest/API E2E checks + `tsc` + `vite build`, and checks live running servers end-to-end.

## Phase 3: Verification Criteria
- [ ] `backend/tests/test_api.py` passes all unit & API E2E tests (onboarding, normal ride ₹5L cover, high-risk storm ride 2x ₹10L cover, sample certificate claim verification + fraud mismatch test, admin stats delta).
- [ ] `frontend` passes TypeScript check (`npx tsc --noEmit`) and production build (`npm run build`) with zero errors.
- [ ] Live backend + frontend start cleanly and pass cross-origin API smoke tests.
- [ ] Zero General Insurance references anywhere in codebase.
