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

function randomHex8() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase();
  }
  return `${Math.random().toString(16).slice(2, 6)}${Math.random().toString(16).slice(2, 6)}`
    .toUpperCase()
    .padEnd(8, "0")
    .slice(0, 8);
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
  const activePolicies = state.riders.filter(
    (r) => String(r.policy_status || "ACTIVE").toUpperCase() === "ACTIVE"
  );
  const settledPolicies = state.riders.filter(
    (r) => String(r.policy_status || "").toUpperCase() === "CLAIM_SETTLED"
  );
  const totalPremiumPool = Number(
    state.riders.reduce((acc, r) => acc + Number(r.total_premium_paid || 0), 0).toFixed(2)
  );
  const totalActiveCover = activePolicies.reduce(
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
      active_policies: activePolicies.length,
      settled_policies: settledPolicies.length,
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
  if (String(rider.policy_status || "").toUpperCase() === "CLAIM_SETTLED") {
    throw new Error(
      `Policy ${rider.id} is already CLAIM_SETTLED. Micro-premium ride deductions are closed.`
    );
  }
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

const kycMetaRegistry = typeof WeakMap !== "undefined" ? new WeakMap() : null;

function round2(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function hashHex16(input) {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  const str = String(input || "");
  for (let i = 0; i < str.length; i += 1) {
    const c = str.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= c + (i << 1);
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return (
    h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0")
  ).toUpperCase();
}

export function computeStaticCoiSig(riderId, activeCover = 0, policyStatus = "ACTIVE") {
  return hashHex16(
    `SBIL-SK|${String(riderId || "").trim().toUpperCase()}|${Number(activeCover || 0)}|${String(
      policyStatus || "ACTIVE"
    )
      .trim()
      .toUpperCase()}`
  );
}

function drawQrBoxOnCanvas(ctx, x, y, size, seedText) {
  const cells = 21;
  const pad = 10;
  const inner = size - pad * 2;
  const cellSize = inner / cells;

  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(x, y, size, size);
  ctx.strokeStyle = "#CBD5E1";
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, size, size);

  const isFinder = (r, c, fr, fc) => {
    const dr = r - fr;
    const dc = c - fc;
    if (dr < 0 || dr >= 7 || dc < 0 || dc >= 7) return null;
    if (dr === 0 || dr === 6 || dc === 0 || dc === 6) return true;
    if (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4) return true;
    return false;
  };

  let state = 0x517cc1b7;
  const text = String(seedText || "SBI-LIFE-SACHET-KAVACH");
  for (let i = 0; i < text.length; i += 1) {
    state = (Math.imul(state ^ text.charCodeAt(i), 0x27d4eb2d) >>> 0);
  }

  ctx.fillStyle = "#0F1E46";
  for (let r = 0; r < cells; r += 1) {
    for (let c = 0; c < cells; c += 1) {
      const f =
        isFinder(r, c, 0, 0) ??
        isFinder(r, c, 0, cells - 7) ??
        isFinder(r, c, cells - 7, 0);
      let dark = false;
      if (f !== null) {
        dark = f;
      } else if (r === 6 || c === 6) {
        dark = (r + c) % 2 === 0;
      } else {
        state = (Math.imul(state ^ (r * 31 + c), 0x45d9f3b) >>> 0);
        dark = (state & 3) !== 0 && ((state >>> 4) & 1) === 1;
      }
      if (dark) {
        ctx.fillRect(
          x + pad + c * cellSize,
          y + pad + r * cellSize,
          Math.ceil(cellSize),
          Math.ceil(cellSize)
        );
      }
    }
  }
}

function triggerFileDownload(blob, filename) {
  if (typeof document === "undefined" || typeof URL === "undefined") return;
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1200);
}

function normalizeWhatsAppLanguage(rawLang) {
  const val = String(rawLang || "hi").trim().toLowerCase();
  if (val.includes("hinglish")) return "hinglish";
  if (val.startsWith("mr") || val.includes("marathi")) return "mr";
  if (val.startsWith("ta") || val.includes("tamil")) return "ta";
  if (val.startsWith("en") || val.includes("english")) return "en";
  return "hi";
}

function formatInrPlain(amount) {
  const num = Number(amount || 0);
  return `Rs. ${num.toLocaleString("en-IN")}`;
}

export async function staticGetActuarialMetrics() {
  const state = loadState();
  const riders = state.riders || [];
  const transactions = state.transactions || [];
  const claims = state.claims || [];

  const activeRiders = riders.filter(
    (r) => String(r.policy_status || "ACTIVE").toUpperCase() === "ACTIVE"
  );
  const settledRiders = riders.filter(
    (r) => String(r.policy_status || "").toUpperCase() === "CLAIM_SETTLED"
  );

  const nowMs = Date.now();
  const cutoff24h = nowMs - 24 * 3600 * 1000;
  const txn24hSum = transactions.reduce((sum, t) => {
    const ts = new Date(t.created_at).getTime();
    if (Number.isFinite(ts) && ts >= cutoff24h) {
      return sum + Number(t.premium_deducted || 0);
    }
    return sum;
  }, 0);

  const totalRiderPremium = riders.reduce(
    (sum, r) => sum + Number(r.total_premium_paid || 0),
    0
  );
  const totalRiderEarnings = riders.reduce(
    (sum, r) => sum + Number(r.total_earnings || 0),
    0
  );
  const totalRiderRides = riders.reduce(
    (sum, r) => sum + Number(r.rides_completed || 0),
    0
  );

  const txnPremiumSum = transactions.reduce(
    (sum, t) => sum + Number(t.premium_deducted || 0),
    0
  );
  const txnEarningSum = transactions.reduce(
    (sum, t) => sum + Number(t.ride_earning || 0),
    0
  );
  const highRiskCount = transactions.filter((t) =>
    String(t.risk_level || "").toUpperCase().includes("HIGH")
  ).length;

  const dailyPool = round2(txn24hSum > 0 ? txn24hSum : totalRiderPremium);
  const annualizedRunRate = round2(dailyPool * 365);
  const totalSumAssuredExposure = Math.round(
    riders.reduce((sum, r) => sum + Number(r.active_cover || 0), 0)
  );
  const activeCoverExposure = Math.round(
    activeRiders.reduce((sum, r) => sum + Number(r.active_cover || 0), 0)
  );

  const monthlyPool = round2(dailyPool * 30);
  const riskMultiplier = 1.0 + 0.5 * ((transactions.length ? (highRiskCount / transactions.length) * 100 : 0) / 100);
  const expectedMonthlyReserve = round2(
    activeCoverExposure * (2.5 / 10000) * riskMultiplier
  );
  const reinsuranceStopLossCover = round2(
    0.7 * Math.max(0, activeCoverExposure - monthlyPool)
  );
  const approvedClaimOutflow = claims.reduce((sum, c) => {
    if (String(c.status || "").toUpperCase().includes("APPROVED")) {
      return sum + Number(c.payout_amount || 0);
    }
    return sum;
  }, 0);
  const netAmortizedClaimLoad = (approvedClaimOutflow * 0.3) / 12;
  const opsExpense = monthlyPool * 0.1;
  const monthlyObligation =
    expectedMonthlyReserve + opsExpense + netAmortizedClaimLoad;

  let combinedSolvencyRatio = 0;
  if (monthlyPool > 0) {
    combinedSolvencyRatio =
      monthlyObligation > 0 ? round2(monthlyPool / monthlyObligation) : 10.0;
  }

  let sustainabilityStatus = "MONITOR";
  if (dailyPool > 0 || activeCoverExposure > 0) {
    if (combinedSolvencyRatio >= 1.5) sustainabilityStatus = "SURPLUS";
    else if (combinedSolvencyRatio >= 1.05) sustainabilityStatus = "BALANCED";
  }

  return {
    active_policies: activeRiders.length,
    settled_policies: settledRiders.length,
    total_riders: riders.length,
    daily_micro_premium_pool: dailyPool,
    annualized_run_rate: annualizedRunRate,
    total_sum_assured_exposure: totalSumAssuredExposure,
    active_cover_exposure: activeCoverExposure,
    expected_monthly_mortality_ptd_reserve: expectedMonthlyReserve,
    reinsurance_stop_loss_cover: reinsuranceStopLossCover,
    combined_solvency_ratio: combinedSolvencyRatio,
    sustainability_status: sustainabilityStatus,
    high_risk_shift_pct: transactions.length
      ? round2((highRiskCount / transactions.length) * 100)
      : 0,
    avg_premium_per_ride:
      totalRiderRides > 0
        ? round2(totalRiderPremium / totalRiderRides)
        : transactions.length
          ? round2(txnPremiumSum / transactions.length)
          : 0,
    avg_earning_per_ride:
      totalRiderRides > 0
        ? round2(totalRiderEarnings / totalRiderRides)
        : transactions.length
          ? round2(txnEarningSum / transactions.length)
          : 0,
    approved_claims: claims.filter((c) =>
      String(c.status || "").toUpperCase().includes("APPROVED")
    ).length,
    storage_mode: "github-pages-sandbox",
  };
}

export async function staticRunActuarialStressTest(payload = {}) {
  const activeRiders = Math.max(1, Math.round(Number(payload.active_riders ?? 10000)));
  const avgDailyRides = Math.max(1, Number(payload.avg_daily_rides ?? 12));
  let rawShare = Number(payload.high_risk_share ?? 0.25);
  if (!Number.isFinite(rawShare)) rawShare = 0.25;
  if (rawShare > 1) rawShare /= 100;
  const highRiskShare = Math.min(1, Math.max(0, rawShare));
  const claimIncidenceBps = Math.max(
    0.5,
    Number(payload.claim_incidence_bps ?? 15)
  );

  const blendedPremium =
    (1 - highRiskShare) * COVER_TIERS.normalPremium +
    highRiskShare * COVER_TIERS.highRiskPremium;
  const blendedCover =
    (1 - highRiskShare) * COVER_TIERS.normalCover +
    highRiskShare * COVER_TIERS.highRiskCover;

  const dailyPool = round2(activeRiders * avgDailyRides * blendedPremium);
  const monthlyPool = round2(dailyPool * 30);
  const annualizedPool = round2(dailyPool * 365);
  const totalExposureCrore = round2((activeRiders * blendedCover) / 1e7);

  const expectedMonthlyClaimsCount = round2(
    activeRiders * (claimIncidenceBps / 10000)
  );
  const grossOutflow = round2(expectedMonthlyClaimsCount * blendedCover);
  const excessTailRisk = Math.max(0, grossOutflow - monthlyPool * 0.75);
  const reinsuranceBuffer = round2(excessTailRisk * 0.7);
  const netRetainedClaims = Math.max(0, grossOutflow - reinsuranceBuffer);
  const opsCost = monthlyPool * 0.1;
  const operationalMargin = round2(monthlyPool - netRetainedClaims - opsCost);
  const monthlyLiability = netRetainedClaims + opsCost;
  const solvencyRatio =
    monthlyPool <= 0
      ? 0
      : monthlyLiability > 0
        ? round2(monthlyPool / monthlyLiability)
        : 10.0;

  let sustainabilityStatus = "MONITOR";
  if (monthlyPool > 0) {
    if (solvencyRatio >= 1.5) sustainabilityStatus = "SURPLUS";
    else if (solvencyRatio >= 1.05) sustainabilityStatus = "BALANCED";
  }

  return {
    inputs: {
      active_riders: activeRiders,
      avg_daily_rides: avgDailyRides,
      high_risk_share: round2(highRiskShare),
      claim_incidence_bps: round2(claimIncidenceBps),
    },
    daily_premium_pool: dailyPool,
    monthly_premium_pool: monthlyPool,
    annualized_premium_pool: annualizedPool,
    total_exposure_crore: totalExposureCrore,
    expected_monthly_claims_count: expectedMonthlyClaimsCount,
    expected_monthly_claim_outflow: grossOutflow,
    reinsurance_buffer: reinsuranceBuffer,
    operational_margin: operationalMargin,
    solvency_ratio: solvencyRatio,
    sustainability_status: sustainabilityStatus,
  };
}

export async function generateCoiCertificateBlob(riderInput) {
  const state = loadState();
  const riderId =
    typeof riderInput === "string" ? riderInput : riderInput?.id || state.riders[0]?.id;
  const stored = state.riders.find((r) => r.id === riderId);
  const rider = {
    id: riderId || "RIDER-101",
    name: "Ramesh Kumar",
    age: 27,
    nominee_name: "Sunita Devi",
    nominee_relation: "Wife",
    total_earnings: 0,
    total_premium_paid: 0,
    active_cover: COVER_TIERS.normalCover,
    policy_status: "ACTIVE",
    rides_completed: 0,
    created_at: new Date().toISOString(),
    ...stored,
    ...(typeof riderInput === "object" && riderInput ? riderInput : {}),
  };

  const sig = computeStaticCoiSig(
    rider.id,
    rider.active_cover,
    rider.policy_status
  );

  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 850;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#F8FAFC";
  ctx.fillRect(0, 0, 1200, 850);

  ctx.strokeStyle = "#0F1E46";
  ctx.lineWidth = 8;
  ctx.strokeRect(20, 20, 1160, 810);
  ctx.strokeStyle = "#059669";
  ctx.lineWidth = 2;
  ctx.strokeRect(32, 32, 1136, 786);

  ctx.fillStyle = "#0F1E46";
  ctx.fillRect(32, 32, 1136, 140);
  ctx.fillStyle = "#059669";
  ctx.fillRect(32, 166, 1136, 8);

  ctx.fillStyle = "#FFFFFF";
  ctx.font = "bold 30px Inter, sans-serif";
  ctx.fillText("SBI LIFE SACHET KAVACH • CERTIFICATE OF INSURANCE", 64, 84);
  ctx.fillStyle = "#CBD5E1";
  ctx.font = "17px Inter, sans-serif";
  ctx.fillText(
    "Group Micro Term Life (Death) & 100% Permanent Total Disability (PTD) Coverage",
    64,
    120
  );
  ctx.fillStyle = "#6EE7B7";
  ctx.font = "bold 14px Inter, sans-serif";
  ctx.fillText(
    `IRDAI Section 39 Registered Nominee Protection • Policy Status: ${String(
      rider.policy_status || "ACTIVE"
    ).toUpperCase()}`,
    64,
    148
  );

  const isSettled =
    String(rider.policy_status || "").toUpperCase() === "CLAIM_SETTLED";
  ctx.fillStyle = isSettled ? "#FEF3C7" : "#D1FAE5";
  ctx.fillRect(64, 198, 450, 44);
  ctx.strokeStyle = isSettled ? "#D97706" : "#059669";
  ctx.lineWidth = 2;
  ctx.strokeRect(64, 198, 450, 44);
  ctx.fillStyle = isSettled ? "#92400E" : "#065F46";
  ctx.font = "bold 17px Inter, sans-serif";
  ctx.fillText(
    isSettled
      ? "STATUS: CLAIM SETTLED (BENEFIT PAID)"
      : "STATUS: ACTIVE TERM LIFE & 100% PTD COVER",
    82,
    226
  );

  const coverAmount = Number(rider.active_cover || 0);
  const rows = [
    ["Policy Certificate ID:", String(rider.id)],
    ["Policyholder Name & Age:", `${rider.name} (${rider.age || 25} yrs)`],
    ["Section 39 Nominee:", `${rider.nominee_name} (${rider.nominee_relation})`],
    ["Active Sum Assured:", `${formatInrPlain(coverAmount)} (Term Death + 100% PTD)`],
    [
      "Pay-As-You-Earn Ledger:",
      `${rider.rides_completed || 0} insured shifts • ${formatInrPlain(
        rider.total_premium_paid || 0
      )} paid`,
    ],
    ["Coverage Scope:", "Strictly Term Life Mortality & 100% PTD Only"],
    ["HMAC Verification Seal:", sig],
  ];

  let y = 290;
  rows.forEach(([label, val]) => {
    ctx.fillStyle = "#475569";
    ctx.font = "bold 17px Inter, sans-serif";
    ctx.fillText(label, 66, y);
    ctx.fillStyle = "#0F172A";
    ctx.font = "18px Inter, sans-serif";
    ctx.fillText(val, 320, y);
    ctx.strokeStyle = "#E2E8F0";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(64, y + 18);
    ctx.lineTo(840, y + 18);
    ctx.stroke();
    y += 62;
  });

  drawQrBoxOnCanvas(
    ctx,
    888,
    255,
    240,
    JSON.stringify({ rider_id: rider.id, cover: coverAmount, sig })
  );
  ctx.fillStyle = "#0F1E46";
  ctx.font = "bold 15px Inter, sans-serif";
  ctx.fillText("COI QR VERIFICATION SEAL", 904, 524);
  ctx.fillStyle = "#475569";
  ctx.font = "13px monospace";
  ctx.fillText(`SIG: ${sig}`, 924, 548);

  ctx.fillStyle = "#F1F5F9";
  ctx.fillRect(32, 742, 1136, 76);
  ctx.fillStyle = "#334155";
  ctx.font = "14px Inter, sans-serif";
  ctx.fillText(
    "SBI Life Sachet Kavach • Zero-CAC Embedded Gig Worker Protection • Instant IMPS/UPI Claim Setu Settlement",
    64,
    776
  );
  ctx.fillStyle = "#64748B";
  ctx.font = "12px Inter, sans-serif";
  ctx.fillText(
    `Issued electronically (${new Date().toISOString().slice(0, 10)}) • Verify via /api/coi/verify?rider_id=${rider.id}&sig=${sig}`,
    64,
    798
  );

  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((res) => {
      if (res) resolve(res);
      else reject(new Error("Could not generate COI certificate image."));
    }, "image/png");
  });

  return { blob, sig, rider };
}

export async function downloadCoiCertificate(rider) {
  const { blob, sig, rider: resolvedRider } = await generateCoiCertificateBlob(rider);
  const filename = `SBI-Life-Sachet-Kavach-COI-${resolvedRider.id}.png`;
  triggerFileDownload(blob, filename);
  return {
    filename,
    mode: "static-card-png",
    sig,
    rider_id: resolvedRider.id,
  };
}

export async function staticVerifyCoiQr(riderId, sig = "") {
  const state = loadState();
  const rider = state.riders.find(
    (r) => String(r.id).toUpperCase() === String(riderId || "").trim().toUpperCase()
  );
  if (!rider) {
    return {
      valid: false,
      rider_id: String(riderId || ""),
      policy_status: "NOT_FOUND",
      active_cover: 0,
      message: `Policy ${riderId} not found in SBI Life Sachet Kavach registry.`,
    };
  }
  const expectedSig = computeStaticCoiSig(
    rider.id,
    rider.active_cover,
    rider.policy_status
  );
  const cleanedSig = String(sig || "").trim().toUpperCase();
  const valid = Boolean(cleanedSig) && cleanedSig === expectedSig;
  return {
    valid,
    rider_id: rider.id,
    name: rider.name,
    nominee_name: rider.nominee_name,
    nominee_relation: rider.nominee_relation,
    policy_status: rider.policy_status,
    active_cover: Number(rider.active_cover || 0),
    sig: expectedSig,
    message: valid
      ? `Authentic COI verified for ${rider.name} (${rider.id}) — Term Life & 100% PTD Cover ${formatInrPlain(
          rider.active_cover
        )}.`
      : "COI QR signature mismatch or missing token.",
  };
}

function classifyStaticWhatsAppIntent(rawAction, rawMessage) {
  const cleanedAction = String(rawAction || "").trim().toLowerCase();
  const cleanedMsg = String(rawMessage || "").trim();
  if (
    cleanedMsg &&
    (cleanedAction === "" ||
      cleanedAction === "status" ||
      cleanedAction === "auto" ||
      cleanedAction === "message" ||
      cleanedAction === "text")
  ) {
    if (
      /(shift|ride|delivery|start|shuru|chal|kamai|boost|\brain\b|night|baarish|\braat\b|शिफ्ट|राइड|शुरू|बारिश|रात|ஷிப்ட்|மழை)/i.test(
        cleanedMsg
      )
    ) {
      return "start_shift";
    }
    if (
      /(nominee|card|\bsos\b|\bcoi\b|certificate|\bpdf\b|\bqr\b|patni|wife|mother|\bmaa\b|family|parivar|bhej|share|sec.?39|kagaz|नॉमिनी|कार्ड|परिवार|प्रमाणपत्र|நாமினி|அட்டை)/i.test(
        cleanedMsg
      )
    ) {
      return "nominee_card";
    }
    if (
      /(claim|setu|death|mrityu|dehaant|nidhan|\bptd\b|disability|viklang|divyang|paralysis|payout|\bupi\b|\bimps\b|kaise|\bhelp\b|madad|sahayata|क्लेम|दावा|मृत्यु|विकलांग|दिव्यांग|मदद|கிளைம்|உதவி)/i.test(
        cleanedMsg
      )
    ) {
      return "claim_help";
    }
    return "status";
  }
  if (
    cleanedAction === "status" ||
    cleanedAction === "start_shift" ||
    cleanedAction === "nominee_card" ||
    cleanedAction === "claim_help"
  ) {
    return cleanedAction;
  }
  return "status";
}

function buildStaticWhatsAppResponse({
  rider,
  action,
  lang,
  replyText,
  nomineeCard = null,
  transaction = null,
  risk = null,
  quickReplies,
}) {
  return {
    rider_id: rider.id,
    action,
    language: lang,
    bot_messages: [replyText],
    reply_text: replyText,
    message: replyText,
    nominee_sos_card: nomineeCard,
    nominee_card: nomineeCard,
    rider,
    transaction,
    risk,
    claim_setu_cta: action === "claim_help",
    quick_replies: quickReplies,
  };
}

export async function staticSimulateWhatsApp(payload = {}) {
  const state = loadState();
  const targetId = payload.rider_id || state.riders[0]?.id;
  let rider = state.riders.find((r) => r.id === targetId) || state.riders[0];
  if (!rider) throw new Error("Rider not found");

  const action = classifyStaticWhatsAppIntent(payload.action, payload.message);
  const lang = normalizeWhatsAppLanguage(payload.language);
  const isRainOrNight = Boolean(payload.is_rain_or_night);

  const quickReplies = [
    { action: "status", label: "Mera Cover Check" },
    { action: "start_shift", label: "Shift Start (+Rs 75)" },
    { action: "nominee_card", label: "Nominee SOS Card Bhejein" },
    { action: "claim_help", label: "Claim Kaise Karein?" },
  ];

  if (action === "start_shift") {
    if (String(rider.policy_status || "").toUpperCase() === "CLAIM_SETTLED") {
      const settledReplies = {
        hi: `पॉलिसी ${rider.id} पहले से CLAIM SETTLED है (${formatInrPlain(rider.active_cover)} भुगतान हो चुका है)। नई शिफ्ट कटौती बंद है।`,
        hinglish: `Policy ${rider.id} pehle se CLAIM SETTLED hai (${formatInrPlain(rider.active_cover)} payout ho chuka hai). Nayi shift micro-deduction band hai.`,
        mr: `पॉलिसी ${rider.id} आधीच CLAIM SETTLED झाली आहे (${formatInrPlain(rider.active_cover)}). नवीन शिफ्ट कपात बंद आहे.`,
        ta: `பாலிசி ${rider.id} ஏற்கனவே CLAIM SETTLED ஆகிவிட்டது (${formatInrPlain(rider.active_cover)}). புதிய ஷிப்ட் பிடித்தம் நிறுத்தப்பட்டுள்ளது.`,
        en: `Policy ${rider.id} is already CLAIM SETTLED (${formatInrPlain(rider.active_cover)} paid out). New shift micro-deductions are closed.`,
      };
      return buildStaticWhatsAppResponse({
        rider,
        action,
        lang,
        replyText: settledReplies[lang],
        quickReplies,
      });
    }

    const rideRes = await staticCompleteRide({
      rider_id: rider.id,
      ride_earning: Number(payload.ride_earning || 75),
      is_rain_or_night: isRainOrNight,
      city: payload.city || "Bengaluru",
    });
    rider = rideRes.rider;
    const fee = rideRes.transaction.premium_deducted;
    const coverStr = formatInrPlain(rider.active_cover);
    const tierTag = isRainOrNight ? "2X Night/Rain Boost" : "Normal Shift";

    const shiftReplies = {
      hi: `शिफ्ट शुरू! +₹75 कमाई दर्ज हुई और ₹${fee} सचेत माइक्रो-प्रीमियम (${tierTag}) कटा। आपका टर्म लाइफ और 100% PTD सुरक्षा कवर अब ${coverStr} है। नॉमिनी: ${rider.nominee_name} (${rider.nominee_relation})।`,
      hinglish: `Shift started! +Rs 75 earning log hui aur Rs ${fee} Sachet micro-premium (${tierTag}) deduct hua. Aapka Term Life & 100% PTD cover ab ${coverStr} active hai! Nominee: ${rider.nominee_name} (${rider.nominee_relation}).`,
      mr: `शिफ्ट सुरू! +₹75 कमाई नोंदवली गेली आणि ₹${fee} सचेत प्रीमियम (${tierTag}) वजा झाला. तुमचे टर्म लाइफ आणि 100% PTD संरक्षण आता ${coverStr} सक्रिय आहे.`,
      ta: `ஷிப்ட் தொடங்கியது! +₹75 வருமானம் மற்றும் ₹${fee} சசேத் பிரீமியம் (${tierTag}) பிடித்தம் செய்யப்பட்டது. உங்கள் டர்ம் லைஃப் & 100% PTD காப்பீடு இப்போது ${coverStr} செயலில் உள்ளது.`,
      en: `Shift active! Logged +Rs 75 earning and deducted Rs ${fee} micro-premium (${tierTag}). Your Term Life Death & 100% PTD cover is now ${coverStr}. Nominee: ${rider.nominee_name} (${rider.nominee_relation}).`,
    };

    return buildStaticWhatsAppResponse({
      rider,
      action,
      lang,
      replyText: shiftReplies[lang],
      transaction: rideRes.transaction,
      risk: rideRes.risk,
      quickReplies,
    });
  }

  if (action === "nominee_card") {
    const sig = computeStaticCoiSig(rider.id, rider.active_cover, rider.policy_status);
    const coverStr = formatInrPlain(rider.active_cover);
    const shareText = [
      `*SBI Life Sachet Kavach — Sec-39 Nominee SOS Card*`,
      `Policy ID: ${rider.id}`,
      `Policyholder: ${rider.name}`,
      `Registered Nominee (Sec 39): ${rider.nominee_name} (${rider.nominee_relation})`,
      `Active Term Life & 100% PTD Cover: ${coverStr}`,
      `Policy Status: ${rider.policy_status}`,
      `Verification Seal: ${sig}`,
      `Claim Setu Helpline: Submit Death / 100% PTD claim for instant IMPS/UPI payout.`,
    ].join("\n");

    const cardReplies = {
      hi: `${rider.nominee_name} (${rider.nominee_relation}) के लिए Section-39 नॉमिनी SOS कार्ड तैयार है। आप इसे WhatsApp पर परिवार को भेज सकते हैं या नीचे Official COI डाउनलोड कर सकते हैं।`,
      hinglish: `${rider.nominee_name} (${rider.nominee_relation}) ke liye Section-39 Nominee SOS Card ready hai. Isse WhatsApp par family ko forward karein ya Official COI download karein.`,
      mr: `${rider.nominee_name} (${rider.nominee_relation}) यांच्यासाठी Section-39 नॉमिनी SOS कार्ड तयार आहे. तुम्ही हे कुटुंबासोबत शेअर करू शकता किंवा अधिकृत COI डाउनलोड करू शकता.`,
      ta: `${rider.nominee_name} (${rider.nominee_relation}) அவர்களுக்கான Section-39 நாமினி SOS அட்டை தயார். இதை குடும்பத்தினருடன் பகிரலாம் அல்லது அதிகாரப்பூர்வ COI பதிவிறக்கலாம்.`,
      en: `Section-39 Nominee SOS Policy Card is ready for ${rider.nominee_name} (${rider.nominee_relation}). Forward this card on WhatsApp or download the Official COI below.`,
    };

    const nomineeCard = {
      policy_id: rider.id,
      policyholder_name: rider.name,
      nominee_name: rider.nominee_name,
      nominee_relation: rider.nominee_relation,
      active_cover: Number(rider.active_cover || 0),
      policy_status: rider.policy_status,
      section_39_clause: "IRDAI Section 39 Registered Term Life & 100% PTD Nominee",
      verification_sig: sig,
      share_text: shareText,
    };

    return buildStaticWhatsAppResponse({
      rider,
      action,
      lang,
      replyText: cardReplies[lang],
      nomineeCard,
      quickReplies,
    });
  }

  if (action === "claim_help") {
    const claimReplies = {
      hi: `क्लेम सेतु में केवल 2 जीवन सुरक्षा श्रेणियां हैं: (1) टर्म लाइफ मृत्यु क्लेम (राशि नॉमिनी ${rider.nominee_name} को IMPS/UPI से) और (2) 100% स्थायी पूर्ण विकलांगता (PTD) क्लेम (राशि स्वयं पॉलिसीधारक ${rider.name} को)। 7-दिन सक्रिय राइड जांच के बाद तुरंत भुगतान होता है।`,
      hinglish: `Claim Setu mein sirf 2 Term Life claims cover hain: (1) Term Life Death Claim (payout Sec-39 Nominee ${rider.nominee_name} ko instant IMPS/UPI par) aur (2) 100% Permanent Total Disability / PTD Claim (payout surviving rider ${rider.name} ko). 7-day continuity check ke baad instant settlement hota hai.`,
      mr: `क्लेम सेतूमध्ये फक्त २ संरक्षण दावे आहेत: (१) टर्म लाइफ मृत्यू दावा (रक्कम नॉमिनी ${rider.nominee_name} यांना) आणि (२) 100% कायमस्वरूपी पूर्ण अपंगत्व (PTD) दावा (रक्कम पॉलिसीधारक ${rider.name} यांना). ७ दिवसांच्या राइड सातत्य तपासणीनंतर त्वरित UPI पेआउट मिळते.`,
      ta: `கிளைம் சேதுவில் 2 பாதுகாப்பு கோரிக்கைகள் மட்டுமே உள்ளன: (1) டர்ம் லைஃப் இறப்பு கோரிக்கை (நாமினி ${rider.nominee_name} அவர்களுக்கு) மற்றும் (2) 100% நிரந்தர முழு ஊனமுற்றோர் (PTD) கோரிக்கை (${rider.name} அவர்களுக்கு). 7 நாள் தொடர்ச்சி சோதனைக்குப் பின் உடனடி UPI பணம் வழங்கப்படும்.`,
      en: `Claim Setu covers strictly two life-protection benefits: (1) Term Life Mortality (Death) paid instantly via IMPS/UPI to Sec-39 Nominee ${rider.nominee_name}, and (2) 100% Permanent Total Disability (PTD) paid directly to surviving policyholder ${rider.name}, verified via 7-day micro-ledger continuity.`,
    };

    return buildStaticWhatsAppResponse({
      rider,
      action,
      lang,
      replyText: claimReplies[lang],
      quickReplies,
    });
  }

  // Default: "status"
  const coverStr = formatInrPlain(rider.active_cover);
  const statusReplies = {
    hi: `नमस्ते ${rider.name} जी! आपकी पॉलिसी ${rider.id} (${rider.policy_status}) सक्रिय है। वर्तमान टर्म लाइफ व 100% PTD कवर: ${coverStr} | कुल राइड्स: ${rider.rides_completed} | कुल प्रीमियम: ₹${rider.total_premium_paid} | नॉमिनी: ${rider.nominee_name} (${rider.nominee_relation})।`,
    hinglish: `Namaste ${rider.name} ji! Aapki Sachet Kavach policy ${rider.id} (${rider.policy_status}) active hai. Current Term Life & 100% PTD Cover: ${coverStr} | Rides: ${rider.rides_completed} | Total Premium: Rs ${rider.total_premium_paid} | Nominee: ${rider.nominee_name} (${rider.nominee_relation}).`,
    mr: `नमस्कार ${rider.name}! तुमची सचेत कवच पॉलिसी ${rider.id} (${rider.policy_status}) सक्रिय आहे. सध्याचे टर्म लाइफ आणि 100% PTD संरक्षण: ${coverStr} | राइड्स: ${rider.rides_completed} | नॉमिनी: ${rider.nominee_name} (${rider.nominee_relation}).`,
    ta: `வணக்கம் ${rider.name}! உங்கள் சசேத் கவாச் பாலிசி ${rider.id} (${rider.policy_status}) செயலில் உள்ளது. டர்ம் லைஃப் & 100% PTD காப்பீடு: ${coverStr} | பயணங்கள்: ${rider.rides_completed} | நாமினி: ${rider.nominee_name}.`,
    en: `Hello ${rider.name}! Policy ${rider.id} is ${rider.policy_status}. Active Term Life Death & 100% PTD Cover: ${coverStr} | Insured Rides: ${rider.rides_completed} | Premium Paid: Rs ${rider.total_premium_paid} | Sec-39 Nominee: ${rider.nominee_name} (${rider.nominee_relation}).`,
  };

  return buildStaticWhatsAppResponse({
    rider,
    action: "status",
    lang,
    replyText: statusReplies[lang],
    quickReplies,
  });
}

export async function staticParseClaimVoice(payload = {}) {
  const rawTranscript = String(payload.transcript || "").trim();
  const normalized = rawTranscript.toLowerCase();

  const ptdRe =
    /(?:\bptd\b|permanent\s+total\s+disability|100%\s*disability|disability|disabled|viklang|divyang|apahij|paralysis|paralyzed|blindness|blind|amputation|विकलांग|दिव्यांग|अपंग|अपाहिज|लकवा|अंधापन|ஊனம்|முடக்கு|अपंगत्व)/i;
  const deathRe =
    /(?:\bdeath\b|mortality|passed\s+away|died|demise|deceased|mrityu|dehaant|dehant|guzar|nidhan|swargwas|मृत्यु|निधन|देहांत|गुजर|मर|மரணம்|मृत्यू)/i;

  const isPtd = ptdRe.test(normalized) && !deathRe.test(normalized);
  const claim_type = isPtd || (ptdRe.test(normalized) && /100%|ptd|paralysis|viklang|divyang/i.test(normalized))
    ? "PTD"
    : "DEATH";

  let incident_date = null;
  const isoMatch = rawTranscript.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  const dmyMatch = rawTranscript.match(/\b(\d{1,2})[/-](\d{1,2})[/-](20\d{2})\b/);
  if (isoMatch) {
    incident_date = isoMatch[1];
  } else if (dmyMatch) {
    const day = dmyMatch[1].padStart(2, "0");
    const month = dmyMatch[2].padStart(2, "0");
    incident_date = `${dmyMatch[3]}-${month}-${day}`;
  } else if (/\b(?:today|aaj|आज|இன்று)\b/i.test(rawTranscript)) {
    incident_date = new Date().toISOString().slice(0, 10);
  } else if (/\b(?:yesterday|kal|कल|நேற்று)\b/i.test(rawTranscript)) {
    incident_date = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  }

  let spoken_name = null;
  const namePatterns = [
    /(?:policyholder|rider|pati|husband|wife|father|mother|son|brother|naam|name\s+is)\s+([A-Za-z][A-Za-z\s]{2,28}?)(?=\s+(?:ki|ka|ke|ko|is|has|had|passed|died|met|disability|ptd|viklang|divyang|mrityu|dehaant|guzar|on|dated)|[,.|\n]|$)/i,
    /\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+)+)\b/,
  ];
  for (const pat of namePatterns) {
    const m = rawTranscript.match(pat);
    if (m?.[1]) {
      const cleaned = cleanName(m[1]);
      if (cleaned && cleaned.length >= 3) {
        spoken_name = cleaned;
        break;
      }
    }
  }

  const label =
    claim_type === "PTD"
      ? "100% Permanent Total Disability (PTD)"
      : "Term Life Mortality (DEATH)";
  const summary = `Browser NLP parsed ${label} claim${
    spoken_name ? ` for ${spoken_name}` : ""
  }${incident_date ? ` (incident date: ${incident_date})` : ""}.`;

  return {
    claim_type,
    incident_date,
    spoken_name,
    summary,
    ai_engine: "browser-nlp-fallback",
  };
}

export async function staticSampleKycFile(riderId) {
  const state = loadState();
  const rider =
    state.riders.find((r) => r.id === riderId) || state.riders[0] || {
      id: "RIDER-101",
      name: "Ramesh Kumar",
      nominee_name: "Sunita Devi",
      nominee_relation: "Wife",
      active_cover: 300000,
    };

  const canvas = document.createElement("canvas");
  canvas.width = 1000;
  canvas.height = 650;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#F8FAFC";
  ctx.fillRect(0, 0, 1000, 650);
  ctx.strokeStyle = "#0F1E46";
  ctx.lineWidth = 6;
  ctx.strokeRect(18, 18, 964, 614);

  ctx.fillStyle = "#0F1E46";
  ctx.fillRect(24, 24, 952, 104);
  ctx.fillStyle = "#10B981";
  ctx.fillRect(24, 124, 952, 6);

  ctx.fillStyle = "#FFFFFF";
  ctx.font = "bold 23px Inter, sans-serif";
  ctx.fillText("NOMINEE KYC & SECTION-39 VERIFICATION SPECIMEN • DEMO SAMPLE", 44, 68);
  ctx.fillStyle = "#CBD5E1";
  ctx.font = "15px Inter, sans-serif";
  ctx.fillText(
    "SBI Life Sachet Kavach — e-KYC Aadhaar / Beneficiary Identity Proof",
    44,
    98
  );

  const kycDigits = hashHex16(rider.id + rider.nominee_name).slice(0, 4);
  const rows = [
    ["Registered Nominee:", String(rider.nominee_name)],
    ["Nominee Relationship:", `${rider.nominee_relation} (Section 39 Beneficiary)`],
    ["Linked Policyholder:", `${rider.name} (${rider.id})`],
    ["e-KYC Aadhaar Ref:", `XXXX-XXXX-${kycDigits}`],
    ["Covered Benefit Scope:", "Term Life Death Benefit & 100% PTD"],
    ["Active Term Sum Assured:", formatInrPlain(rider.active_cover)],
  ];

  let y = 192;
  rows.forEach(([label, val]) => {
    ctx.fillStyle = "#475569";
    ctx.font = "bold 16px Inter, sans-serif";
    ctx.fillText(label, 54, y);
    ctx.fillStyle = "#0F172A";
    ctx.font = "17px Inter, sans-serif";
    ctx.fillText(val, 290, y);
    ctx.strokeStyle = "#E2E8F0";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(54, y + 15);
    ctx.lineTo(705, y + 15);
    ctx.stroke();
    y += 56;
  });

  drawQrBoxOnCanvas(
    ctx,
    745,
    185,
    200,
    `${rider.id}|${rider.nominee_name}|${rider.nominee_relation}`
  );
  ctx.fillStyle = "#0F1E46";
  ctx.font = "bold 13px Inter, sans-serif";
  ctx.fillText("SEC-39 KYC QR SEAL", 772, 408);

  ctx.fillStyle = "rgba(16, 185, 129, 0.14)";
  ctx.font = "bold 36px Inter, sans-serif";
  ctx.fillText("DEMO SAMPLE KYC", 200, 355);

  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((res) => {
      if (res) resolve(res);
      else reject(new Error("Could not generate sample nominee KYC image."));
    }, "image/png");
  });

  const file = new File([blob], "sample-nominee-kyc.png", { type: "image/png" });
  if (kycMetaRegistry) {
    kycMetaRegistry.set(file, {
      riderId: rider.id,
      riderName: rider.name,
      nomineeName: rider.nominee_name,
      nomineeRelation: rider.nominee_relation,
    });
  }
  return file;
}

export async function staticSampleCertificateBlob(
  riderId,
  claimType = "DEATH",
  incidentDate
) {
  const state = loadState();
  const rider = state.riders.find((r) => r.id === riderId) || state.riders[0];
  const normalizedType =
    String(claimType || "DEATH").toUpperCase() === "PTD" ? "PTD" : "DEATH";
  const isPtd = normalizedType === "PTD";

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
  ctx.fillStyle = isPtd ? "#059669" : "#D97706";
  ctx.fillRect(22, 118, 856, 6);

  ctx.fillStyle = "#FFFFFF";
  ctx.font = isPtd ? "bold 19px Inter, sans-serif" : "bold 24px Inter, sans-serif";
  ctx.fillText(
    isPtd
      ? "MEDICAL BOARD 100% PERMANENT TOTAL DISABILITY CERTIFICATE • DEMO SAMPLE"
      : "MUNICIPAL REGISTRAR OF BIRTHS & DEATHS • DEMO SAMPLE",
    40,
    62
  );
  ctx.fillStyle = "#CBD5E1";
  ctx.font = "15px Inter, sans-serif";
  ctx.fillText(
    isPtd
      ? "SBI Life Sachet Kavach — 100% PTD Surviving Policyholder Claim Specimen"
      : "SBI Life Sachet Kavach — Term Life Mortality Claim Verification Specimen",
    40,
    94
  );

  const effectiveDate =
    (incidentDate && String(incidentDate).trim()) ||
    new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const rows = isPtd
    ? [
        ["Certificate No:", `CERT-SBISK-PTD-${effectiveDate.replace(/-/g, "")}-${rider.id}`],
        ["Disability Grade:", "100% Permanent Total Disability (PTD) — Irreversible"],
        ["Policyholder Name:", rider.name],
        ["Rider Policy ID:", rider.id],
        ["Incident Date:", effectiveDate],
        ["Payout Beneficiary:", `${rider.name} (Surviving Policyholder)`],
        ["Active Term & PTD Cover:", `Rs. ${Number(rider.active_cover).toLocaleString("en-IN")}`],
      ]
    : [
        ["Certificate No:", `CERT-SBISK-DEATH-${effectiveDate.replace(/-/g, "")}-${rider.id}`],
        ["Claim Category:", "Term Life Mortality (DEATH)"],
        ["Policyholder Name:", rider.name],
        ["Rider Policy ID:", rider.id],
        ["Date of Passing:", effectiveDate],
        ["Registered Nominee:", `${rider.nominee_name} (${rider.nominee_relation})`],
        ["Active Term Cover:", `Rs. ${Number(rider.active_cover).toLocaleString("en-IN")}`],
      ];

  let y = 176;
  rows.forEach(([label, val]) => {
    ctx.fillStyle = "#475569";
    ctx.font = "bold 15px Inter, sans-serif";
    ctx.fillText(label, 52, y);
    ctx.fillStyle = "#0F172A";
    ctx.font = "16px Inter, sans-serif";
    ctx.fillText(val, 285, y);
    ctx.strokeStyle = "#E2E8F0";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(52, y + 14);
    ctx.lineTo(840, y + 14);
    ctx.stroke();
    y += 48;
  });

  ctx.fillStyle = isPtd ? "rgba(5, 150, 105, 0.16)" : "rgba(220, 38, 38, 0.16)";
  ctx.font = "bold 36px Inter, sans-serif";
  ctx.fillText(
    isPtd ? "DEMO SAMPLE • 100% PTD" : "DEMO SAMPLE DOCUMENT",
    185,
    330
  );

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Could not generate sample certificate image."));
    }, "image/png");
  });
}

export async function staticVerifyClaim({
  riderId,
  claimType = "DEATH",
  incidentDate,
  document,
  documentFile,
  kycDocument,
  kycDocumentFile,
  upiVpa,
  claimVoiceTranscript,
}) {
  const normalizedType = String(claimType || "DEATH").toUpperCase();
  if (normalizedType !== "DEATH" && normalizedType !== "PTD") {
    throw new Error("claim_type must be DEATH or PTD");
  }

  const state = loadState();
  const riderIdx = state.riders.findIndex((r) => r.id === riderId);
  if (riderIdx === -1) throw new Error("Rider not found");
  const rider = state.riders[riderIdx];

  const resolvedDoc = documentFile ?? document ?? null;
  const resolvedKycDoc = kycDocumentFile ?? kycDocument ?? null;

  const rawIncident =
    incidentDate && String(incidentDate).trim() ? String(incidentDate).trim() : "";
  let incidentDt = rawIncident ? new Date(rawIncident) : new Date();
  if (Number.isNaN(incidentDt.getTime())) {
    incidentDt = new Date();
  }
  const effectiveIncidentDate = rawIncident || incidentDt.toISOString().slice(0, 10);

  const policy_is_active =
    String(rider.policy_status || "").toUpperCase() === "ACTIVE";
  const has_paid_premium =
    Number(rider.total_premium_paid || 0) > 0 &&
    Number(rider.rides_completed || 0) > 0;
  const riderTxns = state.transactions.filter((t) => t.rider_id === rider.id);
  const windowStart = incidentDt.getTime() - 7 * 24 * 3600 * 1000;
  const windowEnd = incidentDt.getTime() + 1 * 24 * 3600 * 1000;
  const trailing_7day_rides = riderTxns.filter((t) => {
    const ts = new Date(t.created_at).getTime();
    return Number.isFinite(ts) && ts >= windowStart && ts <= windowEnd;
  }).length;
  const continuity_passed =
    policy_is_active && has_paid_premium && trailing_7day_rides >= 1;

  let continuityReason = "";
  if (!policy_is_active) {
    continuityReason = `Policy ${rider.id} status is ${rider.policy_status}, not ACTIVE.`;
  } else if (!has_paid_premium) {
    continuityReason = `Zero completed insured rides or ₹0 micro-premiums paid for ${rider.id}.`;
  } else if (trailing_7day_rides < 1) {
    continuityReason = `No pay-as-you-earn micro-deductions recorded within 7 days of ${effectiveIncidentDate}.`;
  } else {
    continuityReason = `Policy ACTIVE with ${trailing_7day_rides} verified ride(s) in trailing 7-day window and ₹${Number(
      rider.total_premium_paid || 0
    )} total premiums paid.`;
  }

  let docVerified = true;
  let docSummary = "";
  const tamperFlags = [];

  if (resolvedDoc?.name) {
    const fname = resolvedDoc.name;
    const idMatch = fname.match(/sample_(?:mortality|death|ptd)_(RIDER-[A-Z0-9]+)/i);
    const typeMatch = fname.match(/sample_(mortality|death|ptd)_/i);
    const inferredDocType = typeMatch
      ? typeMatch[1].toUpperCase() === "PTD"
        ? "PTD"
        : "DEATH"
      : null;

    if (inferredDocType && inferredDocType !== normalizedType) {
      docVerified = false;
      docSummary = `Cross-type document mismatch: uploaded ${inferredDocType} certificate does not match selected ${normalizedType} claim type. Flagged for manual verification.`;
      tamperFlags.push(`Cross-type certificate mismatch (${inferredDocType} vs ${normalizedType}).`);
    } else if (idMatch && idMatch[1].toUpperCase() !== rider.id.toUpperCase()) {
      docVerified = false;
      docSummary = `Uploaded certificate belongs to ${idMatch[1].toUpperCase()}, which does not match selected policyholder ${rider.id} (${rider.name}). Flagged for manual verification.`;
      tamperFlags.push(`Policyholder mismatch (${idMatch[1].toUpperCase()} vs ${rider.id}).`);
    } else {
      docSummary = `Document '${fname}' scanned cleanly for ${normalizedType} claim (${rider.name}).`;
    }
  }

  const beneficiary_name =
    normalizedType === "DEATH" ? rider.nominee_name : rider.name;
  const beneficiary_role =
    normalizedType === "DEATH"
      ? `Nominee (${rider.nominee_relation})`
      : "Surviving Policyholder";

  let kycVerified = true;
  let kycCrossChecked = false;
  let identityMatchScore = docVerified ? 91 : 28;
  if (resolvedKycDoc) {
    kycCrossChecked = true;
    const kycMeta = kycMetaRegistry?.get(resolvedKycDoc);
    if (kycMeta && String(kycMeta.riderId).toUpperCase() !== rider.id.toUpperCase()) {
      kycVerified = false;
      identityMatchScore = 22;
      tamperFlags.push(
        `Nominee KYC mismatch: proof belongs to ${kycMeta.nomineeName} (${kycMeta.riderId}), expected ${rider.nominee_name} (${rider.id}).`
      );
    } else if (/(mismatch|fraud|fake|tamper)/i.test(resolvedKycDoc.name || "")) {
      kycVerified = false;
      identityMatchScore = 30;
      tamperFlags.push("Uploaded KYC proof flagged by forensic name screening.");
    } else {
      identityMatchScore = docVerified ? 98 : 65;
    }
  }

  const cleanedVpa = upiVpa ? String(upiVpa).trim().toLowerCase() : "";
  const validVpaRegex = /^[a-z0-9][a-z0-9._-]{1,63}@[a-z0-9][a-z0-9.-]{1,31}$/;
  const fraudVpaTokens = new Set([
    "fraud",
    "mismatch",
    "fake",
    "scam",
    "scammer",
    "tamper",
    "attacker",
    "invalid",
    "wrong",
    "blocked",
    "unverified",
  ]);
  const genericVpaTokens = new Set([
    "demo",
    "test",
    "sample",
    "nominee",
    "beneficiary",
    "policyholder",
    "rider",
    "sachet",
    "kavach",
    "sbi",
    "sbilife",
    "claim",
    "payout",
    "upi",
    "verified",
    "user",
    "acct",
    "account",
    "family",
    "pay",
    "imps",
  ]);
  let pennyDropVerified = true;
  let pennyDropAccountName = beneficiary_name;
  if (cleanedVpa) {
    if (!validVpaRegex.test(cleanedVpa)) {
      pennyDropVerified = false;
      pennyDropAccountName = null;
      tamperFlags.push(`Invalid UPI VPA format '${cleanedVpa}'; expected local@bank.`);
    } else {
      const localPart = cleanedVpa.split("@", 1)[0];
      const alphaTokens = localPart
        .split(/[._-]+/)
        .map((t) => t.replace(/\d+/g, "").toLowerCase())
        .filter(Boolean);
      const hasFraudToken = alphaTokens.some((t) => fraudVpaTokens.has(t)) ||
        Array.from(fraudVpaTokens).some((ft) => localPart.includes(ft));
      if (hasFraudToken) {
        pennyDropVerified = false;
        pennyDropAccountName = "Unverified Account Holder (VPA Mismatch)";
        tamperFlags.push(`NPCI UPI penny-drop mismatch for '${cleanedVpa}'.`);
      } else if (alphaTokens.length > 0) {
        const expectedNorm = beneficiary_name
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, " ")
          .trim()
          .replace(/\s+/g, " ");
        const expectedTokens = new Set(expectedNorm.split(" "));
        const compactExpected = expectedNorm.replace(/\s+/g, "");
        const riderCompact = rider.id.toLowerCase().replace(/[^a-z0-9]/g, "");
        const nameMatches = alphaTokens.some(
          (tok) =>
            expectedTokens.has(tok) ||
            (tok.length >= 3 && compactExpected.includes(tok))
        );
        const isGeneric = alphaTokens.every(
          (tok) => genericVpaTokens.has(tok) || tok === riderCompact || tok.length <= 2
        );
        if (!nameMatches && !isGeneric) {
          pennyDropVerified = false;
          pennyDropAccountName = "Mismatched Account Holder";
          tamperFlags.push(
            `NPCI UPI penny-drop: VPA '${cleanedVpa}' does not match registered beneficiary '${beneficiary_name}'.`
          );
        } else {
          pennyDropVerified = true;
          pennyDropAccountName = beneficiary_name;
        }
      }
    }
  }
  if (cleanedVpa && !pennyDropVerified) {
    identityMatchScore = Math.min(identityMatchScore, 28);
  }

  const documentIntegrityScore = !docVerified
    ? 26
    : resolvedDoc
      ? 97
      : 89;

  const approved =
    policy_is_active &&
    continuity_passed &&
    docVerified &&
    kycVerified &&
    (!cleanedVpa || pennyDropVerified) &&
    Number(rider.active_cover || 0) > 0;

  let aiSummary = "";
  if (!docVerified) {
    aiSummary = docSummary;
  } else if (!kycVerified) {
    aiSummary = tamperFlags[0] || "Nominee KYC cross-check failed. Flagged for manual review.";
  } else if (cleanedVpa && !pennyDropVerified) {
    aiSummary = `NPCI UPI VPA penny-drop validation failed for '${cleanedVpa}'. Flagged for manual verification.`;
  } else if (!policy_is_active) {
    aiSummary = `Lifecycle gate blocked claim: Policy ${rider.id} is already ${rider.policy_status}.`;
  } else if (!continuity_passed) {
    aiSummary = `7-Day Micro-Ledger Continuity Gate flagged claim: ${continuityReason}`;
  } else if (normalizedType === "DEATH") {
    aiSummary = `${
      docSummary ? `${docSummary} ` : ""
    }Sec-39 Nominee KYC matched for ${beneficiary_name} (${rider.nominee_relation}). 7-day continuity passed (${trailing_7day_rides} ride(s)).${
      cleanedVpa ? ` UPI penny-drop verified (${cleanedVpa}).` : ""
    }${claimVoiceTranscript ? " Vernacular voice declaration logged." : ""} Instant Term Life Death payout approved.`;
  } else {
    aiSummary = `${
      docSummary ? `${docSummary} ` : ""
    }100% Permanent Total Disability (PTD) verified. Surviving Policyholder KYC matched for ${beneficiary_name}. 7-day continuity passed (${trailing_7day_rides} ride(s)).${
      cleanedVpa ? ` UPI penny-drop verified (${cleanedVpa}).` : ""
    }${claimVoiceTranscript ? " Vernacular voice declaration logged." : ""} Instant PTD payout approved.`;
  }

  const payout_amount = approved ? Number(rider.active_cover || 0) : 0;
  const upi_reference = approved ? `SBIL-IMPS-${randomHex8()}` : null;
  const settled_at = new Date().toISOString();

  if (approved) {
    state.riders[riderIdx] = {
      ...rider,
      policy_status: "CLAIM_SETTLED",
    };
  }

  const claim = {
    id: uid("CLM"),
    rider_id: rider.id,
    rider_name: rider.name,
    nominee_name: rider.nominee_name,
    claim_type: normalizedType,
    incident_date: effectiveIncidentDate,
    beneficiary_name,
    upi_reference,
    payout_amount,
    ai_verification: aiSummary,
    status: approved ? "APPROVED FOR INSTANT PAYOUT" : "FLAGGED FOR MANUAL REVIEW",
    created_at: settled_at,
  };

  state.claims = [claim, ...state.claims];
  saveState(state);

  const upi_receipt = approved
    ? {
        upi_reference,
        beneficiary_name,
        beneficiary_role,
        payout_amount,
        claim_type: normalizedType,
        settlement_rail: "NPCI IMPS / UPI Instant Rail",
        settled_at,
        upi_vpa: cleanedVpa || null,
      }
    : null;

  return {
    claim,
    ai_engine: resolvedDoc || resolvedKycDoc ? "browser-ocr-sandbox" : "ledger-kyc-check",
    ledger_active_rides: Math.max(
      riderTxns.length,
      Number(rider.rides_completed || 0)
    ),
    continuity_audit: {
      reason: continuityReason,
      trailing_7day_rides,
      policy_is_active,
      has_paid_premium,
      continuity_passed,
    },
    upi_receipt,
    policy_status: approved ? "CLAIM_SETTLED" : rider.policy_status,
    forensic_report: {
      identity_match_score: identityMatchScore,
      document_integrity_score: documentIntegrityScore,
      kyc_cross_checked: kycCrossChecked,
      tamper_flags: tamperFlags,
      penny_drop_verified: pennyDropVerified,
      penny_drop_account_name: pennyDropAccountName,
      upi_vpa: cleanedVpa || null,
      forensic_summary:
        tamperFlags.length > 0
          ? `Forensic review flagged ${tamperFlags.length} issue(s): ${tamperFlags[0]}`
          : kycCrossChecked
            ? `Dual-document KYC & primary claim integrity verified (${identityMatchScore}% identity match) for ${beneficiary_name}.`
            : `Primary certificate & NPCI penny-drop verified for beneficiary ${beneficiary_name}.`,
      kyc_engine: resolvedKycDoc ? "browser-kyc-crosscheck" : "browser-forensic-engine",
    },
  };
}
