# SBI Life Sachet Kavach — IdeationX 3.0 Prototype

**Pay-As-You-Earn Micro Term-Life & Permanent Total Disability Protection** for India's gig delivery workforce, aligned with **"Insurance for All by 2047"**.

> **IdeationX 3.0 Compliance:** Strictly **Term Life Insurance & Permanent Total Disability Protection** only. Zero General Insurance features or claims are included.

---

## Project Structure

```text
SBI/
├── PLAN.md
├── README.md
├── start_dev.ps1
├── .env.example
├── supabase/
│   ├── schema.sql
│   └── seed.sql
├── backend/
│   ├── .env
│   ├── .env.example
│   ├── requirements.txt
│   ├── app/
│   │   ├── config.py
│   │   ├── database.py
│   │   ├── schemas.py
│   │   ├── main.py
│   │   └── services/
│   │       ├── ai_service.py
│   │       ├── risk_engine.py
│   │       └── certificate_gen.py
│   └── tests/
│       └── test_api.py
└── frontend/
    ├── .env
    ├── .env.example
    ├── package.json
    ├── index.html
    └── src/
        ├── App.jsx
        ├── main.jsx
        ├── lib/
        │   ├── api.js
        │   ├── constants.js
        │   └── utils.js
        └── components/
            ├── Navbar.jsx
            ├── VoiceOnboard.jsx
            ├── RiderApp.jsx
            ├── LeafletRiskMap.jsx
            ├── ClaimSetu.jsx
            ├── AdminBoard.jsx
            └── ui/
```

---

## Quick Start (Zero-Setup Local Demo)

By default, when `SUPABASE_URL`/`SUPABASE_KEY` and `GEMINI_API_KEY` are placeholders or unset, the backend uses a local **SQLite** mirror (`backend/data/sachet_kavach.db`) seeded identically to `supabase/seed.sql` (`RIDER-101` Ramesh Kumar + `TXN-1001`) and local NLP/PIL fallbacks so the entire demo runs immediately.

### Option A: One-Command Unified Server (`http://localhost:8000/`)
```powershell
.\start_dev.ps1
```
Serves BOTH the React frontend (`frontend/dist`) and FastAPI `/api/*` backend from a single origin:
- **Live App:** http://localhost:8000/
- **Swagger UI:** http://localhost:8000/docs

### Option B: Run Manually

**1. Build Frontend & Start Unified Server (`http://localhost:8000/`)**
```powershell
cd frontend
npm install
npm run build
cd ..
python -m uvicorn backend.app.main:app --host 0.0.0.0 --port 8000
```

**2. Optional Frontend Hot-Reload Dev Mode (`http://localhost:5173/`, proxying `/api` to `8000`)**
```powershell
cd frontend
npm run dev
```

---

## Optional Production Keys (`MongoDB Atlas`, `Gemini 2.5 Flash`, & `Supabase`)

1. **MongoDB Atlas (Preferred Cloud DB)**:
   - Create a free M0 cluster at https://cloud.mongodb.com/
   - Set `MONGODB_URI` (e.g. `mongodb+srv://<user>:<password>@cluster0.xxxxx.mongodb.net/?retryWrites=true&w=majority`) and `MONGODB_DB_NAME=sbi_sachet_kavach` in `backend/.env` (collections & seed rider `RIDER-101` auto-initialize on startup).
2. **Google Gemini 2.5 Flash**:
   - Create an API key at https://aistudio.google.com/app/apikey
   - Set `GEMINI_API_KEY` in `backend/.env` to enable live Gemini 2.5 Flash structured JSON voice extraction and Multimodal Vision claim verification.
3. **Supabase PostgreSQL (Alternative Cloud DB)**:
   - Paste and run `supabase/schema.sql`, then `supabase/seed.sql` in your Supabase SQL Editor, and set `SUPABASE_URL` / `SUPABASE_KEY` in `backend/.env` (used if `MONGODB_URI` is left blank).

---

## Judge Demo Flow (3 Interactive Tabs)

1. **Gig-Worker App** (`VoiceOnboard.jsx` + `RiderApp.jsx`):
   - Speak or pick a sample Hindi/Tamil/English phrase → `POST /api/onboard-voice` issues a `RIDER-XXXXXX` policy with **₹2,00,000** active starter Term Life cover.
   - Click **Complete Delivery (+₹70)** → `POST /api/complete-ride` deducts **₹2** (`NORMAL SHIFT`) and sets cover to **₹3,00,000**.
   - Toggle **Heavy Rain / Late Night Shift** and complete a ride → deducts **₹4** (`HIGH RISK (Night/Rain 2X Boost)`) and boosts cover to **₹6,00,000**.
2. **Claim Setu** (`ClaimSetu.jsx`):
   - Upload a mortality certificate (or click **1-Click Sample & Verify**) → `POST /api/verify-claim` verifies policyholder/nominee & ledger and creates an **APPROVED FOR INSTANT PAYOUT** claim.
3. **SBI Life Dashboard** (`AdminBoard.jsx`):
   - Live metrics from `GET /api/dashboard`: Active Gig Policies, Micro-Premium Pool, High-Risk 2X Boosts, Claim Setu Payout Feed, and Transaction Ledger.
