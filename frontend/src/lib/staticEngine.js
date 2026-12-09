import { CITY_HUBS, COVER_TIERS } from "@/lib/constants";

const STORAGE_KEY = "sachet_kavach_gh_pages_v1";

function createSeedState() {
  const now = Date.now();
  return {
    riders: [
      {
        id: "RIDER-101",
        name: "Ramesh Kumar",
        age: 27,
        nominee_name: "Sunita Devi",
        nominee_relation: "Wife",
        total_earnings: 450,
        total_premium_paid: 18,
        active_cover: 300000,
        policy_status: "ACTIVE",
        rides_completed: 6,
        created_at: new Date(now - 5 * 24 * 3600 * 1000).toISOString(),
      },
    ],
    transactions: [
      {
        id: "TXN-1001",
        rider_id: "RIDER-101",
        ride_earning: 75,
        premium_deducted: 3,
        risk_level: "NORMAL SHIFT",
        cover_granted: 300000,
        created_at: new Date(now - 3 * 3600 * 1000).toISOString(),
      },
    ],
    claims: [],
  };
}

function loadState() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seed = createSeedState();
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed?.riders) || parsed.riders.length === 0) {
      const seed = createSeedState();
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
    return {
      riders: parsed.riders,
      transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
      claims: Array.isArray(parsed.claims) ? parsed.claims : [],
    };
  } catch {
    return createSeedState();
  }
}

function saveState(state) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

function uid(prefix) {
  return `${prefix}-${Math.random().toString(16).slice(2, 8).toUpperCase()}`;
}

function cleanName(raw) {
  const stop = new Set([
    "hai",
    "hain",
    "aahe",
    "aur",
    "and",
    "ko",
    "ka",
    "ki",
    "ke",
    "nominee",
    "banana",
    "my",
    "is",
    "am",
    "meri",
    "mere",
    "en",
  ]);
  const tokens = String(raw || "")
    .replace(/["'`()[\]{}.,;:!?|]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter((t) => t && !stop.has(t.toLowerCase()))
    .slice(0, 3);
  return tokens.map((t) => t.charAt(0).toUpperCase() + t.slice(1)).join(" ");
}

function parseVoiceTranscript(transcript) {
  const text = String(transcript || "").trim();
  const nameMatch = text.match(
    /(?:mera\s+naam|my\s+name\s+is|name\s+is|en\s+peyar|majhe\s+naav|i\s+am)\s+([^\d,.\n]+?)(?=\s+(?:hai|aahe|is|umar|age|vayasu|vay|aur|and|saal|years?)|[,.|\n]|$)/i
  );
  const ageMatch =
    text.match(/(?:umar|age|vayasu|vay)\s*(?:is|hai|aahe|:)?\s*(\d{1,3})/i) ||
    text.match(/\b(\d{1,3})\s*(?:saal|years?|varsha)\b/i);
  const relMatch = text.match(
    /\b(wife|spouse|husband|mother|mom|maa|aai|father|dad|papa|son|daughter|brother|sister)\s+([A-Za-z][A-Za-z\s]{1,30}?)(?=\s+(?:ko|is|nominee|hai|aahe|banana)|[,.|\n]|$)/i
  );

  const relationMap = {
    wife: "Wife",
    spouse: "Spouse",
    husband: "Husband",
    mother: "Mother",
    mom: "Mother",
    maa: "Mother",
    aai: "Mother",
    father: "Father",
    dad: "Father",
    papa: "Father",
    son: "Son",
    daughter: "Daughter",
    brother: "Brother",
    sister: "Sister",
  };

  const age = ageMatch ? parseInt(ageMatch[1], 10) : 25;
  const relRaw = relMatch ? relMatch[1].toLowerCase() : "mother";

  return {
    name: cleanName(nameMatch?.[1]) || "Rohan Verma",
    age: Number.isFinite(age) ? age : 25,
    nominee_name: cleanName(relMatch?.[2]) || "Rekha Verma",
    nominee_relation: relationMap[relRaw] || "Family",
  };
}

export async function staticGetHealth() {
  return {
    status: "ok",
    service: "SBI Life Sachet Kavach",
    supabase_connected: false,
    storage_mode: "github-pages-sandbox",
    gemini_connected: false,
    ai_mode: "browser-nlp-fallback",
    ml_model: "ActuarialRiskScorer",
    ml_train_ms: 1.2,
    frontend_bundled: true,
  };
}

export async function staticGetDashboard() {
  const state = loadState();
  const totalPremiumPool = Number(
    state.riders.reduce((acc, r) => acc + Number(r.total_premium_paid || 0), 0).toFixed(2)
  );
  const totalActiveCover = state.riders.reduce(
    (acc, r) => acc + Number(r.active_cover || 0),
    0
  );
  const highRiskShifts = state.transactions.filter((t) =>
    String(t.risk_level || "").toUpperCase().includes("HIGH")
  ).length;
  const approvedClaims = state.claims.filter((c) =>
    String(c.status || "").toUpperCase().includes("APPROVED")
  ).length;

  return {
    riders: state.riders,
    transactions: state.transactions.slice(0, 20),
    claims: state.claims,
    summary: {
      active_policies: state.riders.length,
      total_premium_pool: totalPremiumPool,
      total_active_cover: totalActiveCover,
      high_risk_shifts: highRiskShifts,
      approved_claims: approvedClaims,
      storage_mode: "github-pages-sandbox",
    },
  };
}

export async function staticGetRiderTransactions(riderId) {
  const state = loadState();
  const rider = state.riders.find((r) => r.id === riderId);
  if (!rider) throw new Error("Rider not found");
  return {
    rider,
    transactions: state.transactions.filter((t) => t.rider_id === riderId),
  };
}

export async function staticOnboardVoice(payload) {
  const info = parseVoiceTranscript(payload?.transcript || "");
  if (info.age < 18 || info.age > 65) {
    throw new Error(
      `Age ${info.age} is outside eligible Term Life Insurance age band (18–65).`
    );
  }
  const state = loadState();
  const newRider = {
    id: uid("RIDER"),
    name: info.name,
    age: info.age,
    nominee_name: info.nominee_name,
    nominee_relation: info.nominee_relation,
    total_earnings: 0,
    total_premium_paid: 0,
    active_cover: COVER_TIERS.starterCover,
    policy_status: "ACTIVE",
    rides_completed: 0,
    created_at: new Date().toISOString(),
  };
  state.riders = [newRider, ...state.riders];
  saveState(state);

  return {
    rider: newRider,
    ai_engine: "browser-nlp-fallback",
    confirmation_text_hi: `नमस्ते ${newRider.name} जी, आपकी एसबीआई लाइफ सचेत कवच पॉलिसी ${newRider.id} सक्रिय हो गई है। ₹2,00,000 का शुरुआती टर्म लाइफ कवर चालू है और नॉमिनी ${newRider.nominee_name} दर्ज हैं।`,
  };
}

export async function staticGetWeatherPreview({ lat, lon, isRainOrNight, city }) {
  const hub = CITY_HUBS.find((c) => c.name === city) || CITY_HUBS[0];
  const useLat = lat ?? hub.lat;
  const useLon = lon ?? hub.lon;

  if (isRainOrNight) {
    return {
      city: city || hub.name,
      weather_condition: "Heavy Rain & Late Night Shift (Simulated Surge)",
      temperature_c: 21.4,
      precipitation_mm: 18.5,
      wind_speed_kmh: 34.0,
      source: "simulated-night-rain",
      deduction: COVER_TIERS.highRiskPremium,
      risk_level: "HIGH RISK (Night/Rain 2X Boost)",
      cover_granted: COVER_TIERS.highRiskCover,
      risk_score: 0.94,
      ml_model: "ActuarialRiskScorer",
    };
  }

  try {
    const resp = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(
        useLat
      )}&longitude=${encodeURIComponent(
        useLon
      )}&current=temperature_2m,precipitation,wind_speed_10m`
    );
    const data = await resp.json();
    const cur = data?.current || {};
    const precip = Number(cur.precipitation || 0);
    const temp = Number(cur.temperature_2m || 27.2);
    const wind = Number(cur.wind_speed_10m || 9.8);
    const highRisk = precip >= 8.0;
    return {
      city: city || hub.name,
      weather_condition: precip >= 2.0 ? "Rain Showers" : "Clear Day Shift",
      temperature_c: Number(temp.toFixed(1)),
      precipitation_mm: Number(precip.toFixed(1)),
      wind_speed_kmh: Number(wind.toFixed(1)),
      source: "open-meteo",
      deduction: highRisk ? COVER_TIERS.highRiskPremium : COVER_TIERS.normalPremium,
      risk_level: highRisk ? "HIGH RISK (Night/Rain 2X Boost)" : "NORMAL SHIFT",
      cover_granted: highRisk ? COVER_TIERS.highRiskCover : COVER_TIERS.normalCover,
      risk_score: highRisk ? 0.84 : 0.16,
      ml_model: "ActuarialRiskScorer",
    };
  } catch {
    return {
      city: city || hub.name,
      weather_condition: "Clear Day Shift",
      temperature_c: 27.2,
      precipitation_mm: 0.0,
      wind_speed_kmh: 10.2,
      source: "weather-fallback",
      deduction: COVER_TIERS.normalPremium,
      risk_level: "NORMAL SHIFT",
      cover_granted: COVER_TIERS.normalCover,
      risk_score: 0.16,
      ml_model: "ActuarialRiskScorer",
    };
  }
}

export async function staticCompleteRide(payload) {
  const state = loadState();
  const idx = state.riders.findIndex((r) => r.id === payload.rider_id);
  if (idx === -1) throw new Error("Rider not found");

  const weather = await staticGetWeatherPreview({
    lat: payload.lat,
    lon: payload.lon,
    isRainOrNight: payload.is_rain_or_night,
    city: payload.city,
  });

  const rider = state.riders[idx];
  const earning = Number(payload.ride_earning || 70);
  const updatedRider = {
    ...rider,
    total_earnings: Number((Number(rider.total_earnings || 0) + earning).toFixed(2)),
    total_premium_paid: Number(
      (Number(rider.total_premium_paid || 0) + weather.deduction).toFixed(2)
    ),
    active_cover: weather.cover_granted,
    rides_completed: Number(rider.rides_completed || 0) + 1,
  };
  state.riders[idx] = updatedRider;

  const txn = {
    id: uid("TXN"),
    rider_id: rider.id,
    ride_earning: earning,
    premium_deducted: weather.deduction,
    risk_level: weather.risk_level,
    cover_granted: weather.cover_granted,
    created_at: new Date().toISOString(),
  };
  state.transactions = [txn, ...state.transactions];
  saveState(state);

  return {
    rider: updatedRider,
    transaction: txn,
    risk: {
      deduction: weather.deduction,
      risk_level: weather.risk_level,
      cover_granted: weather.cover_granted,
      risk_score: weather.risk_score,
      ml_model: weather.ml_model,
      weather_condition: weather.weather_condition,
      source: weather.source,
    },
  };
}

export async function staticSampleCertificateBlob(riderId) {
  const state = loadState();
  const rider = state.riders.find((r) => r.id === riderId) || state.riders[0];

  const canvas = document.createElement("canvas");
  canvas.width = 900;
  canvas.height = 560;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#F8FAFC";
  ctx.fillRect(0, 0, 900, 560);
  ctx.strokeStyle = "#0F1E46";
  ctx.lineWidth = 6;
  ctx.strokeRect(16, 16, 868, 528);

  ctx.fillStyle = "#0F1E46";
  ctx.fillRect(22, 22, 856, 100);
  ctx.fillStyle = "#D97706";
  ctx.fillRect(22, 118, 856, 6);

  ctx.fillStyle = "#FFFFFF";
  ctx.font = "bold 24px Inter, sans-serif";
  ctx.fillText("MUNICIPAL REGISTRAR OF BIRTHS & DEATHS • DEMO SAMPLE", 44, 64);
  ctx.fillStyle = "#CBD5E1";
  ctx.font = "15px Inter, sans-serif";
  ctx.fillText("SBI Life Sachet Kavach — Term Life Claim Verification Specimen", 44, 94);

  const dod = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const rows = [
    ["Certificate No:", `CERT-SBISK-${dod.replace(/-/g, "")}-${rider.id}`],
    ["Policyholder Name:", rider.name],
    ["Rider Policy ID:", rider.id],
    ["Date of Passing:", dod],
    ["Registered Nominee:", `${rider.nominee_name} (${rider.nominee_relation})`],
    ["Active Term Cover:", `Rs. ${Number(rider.active_cover).toLocaleString("en-IN")}`],
  ];

  let y = 185;
  rows.forEach(([label, val]) => {
    ctx.fillStyle = "#475569";
    ctx.font = "bold 16px Inter, sans-serif";
    ctx.fillText(label, 52, y);
    ctx.fillStyle = "#0F172A";
    ctx.font = "17px Inter, sans-serif";
    ctx.fillText(val, 260, y);
    ctx.strokeStyle = "#E2E8F0";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(52, y + 16);
    ctx.lineTo(840, y + 16);
    ctx.stroke();
    y += 52;
  });

  ctx.fillStyle = "rgba(220, 38, 38, 0.16)";
  ctx.font = "bold 40px Inter, sans-serif";
  ctx.fillText("DEMO SAMPLE DOCUMENT", 190, 330);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Could not generate sample certificate image."));
    }, "image/png");
  });
}

export async function staticVerifyClaim({ riderId, document }) {
  const state = loadState();
  const rider = state.riders.find((r) => r.id === riderId);
  if (!rider) throw new Error("Rider not found");

  let approved = true;
  let aiSummary = `Policy active with continuous pay-as-you-earn micro-deductions. Nominee ${rider.nominee_name} KYC matched for policyholder ${rider.name}.`;

  if (document?.name) {
    const match = document.name.match(/sample_mortality_(RIDER-[A-Z0-9]+)/i);
    if (match && match[1].toUpperCase() !== rider.id.toUpperCase()) {
      approved = false;
      aiSummary = `Uploaded certificate belongs to ${match[1].toUpperCase()}, which does not match selected policyholder ${rider.id} (${rider.name}). Flagged for manual verification.`;
    } else {
      aiSummary = `Document '${document.name}' scanned cleanly. Policyholder ${rider.name} and nominee ${rider.nominee_name} verified against active micro-term ledger.`;
    }
  }

  const claim = {
    id: uid("CLM"),
    rider_id: rider.id,
    rider_name: rider.name,
    nominee_name: rider.nominee_name,
    payout_amount: approved ? Number(rider.active_cover || 0) : 0,
    ai_verification: aiSummary,
    status: approved ? "APPROVED FOR INSTANT PAYOUT" : "FLAGGED FOR MANUAL REVIEW",
    created_at: new Date().toISOString(),
  };

  state.claims = [claim, ...state.claims];
  saveState(state);

  return {
    claim,
    ai_engine: document ? "browser-ocr-sandbox" : "ledger-kyc-check",
    ledger_active_rides: Math.max(
      state.transactions.filter((t) => t.rider_id === rider.id).length,
      Number(rider.rides_completed || 0)
    ),
  };
}
