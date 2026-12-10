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
}) {
  const normalizedType = String(claimType || "DEATH").toUpperCase();
  if (normalizedType !== "DEATH" && normalizedType !== "PTD") {
    throw new Error("claim_type must be DEATH or PTD");
  }

  const state = loadState();
  const riderIdx = state.riders.findIndex((r) => r.id === riderId);
  if (riderIdx === -1) throw new Error("Rider not found");
  const rider = state.riders[riderIdx];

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
  if (document?.name) {
    const fname = document.name;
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
    } else if (idMatch && idMatch[1].toUpperCase() !== rider.id.toUpperCase()) {
      docVerified = false;
      docSummary = `Uploaded certificate belongs to ${idMatch[1].toUpperCase()}, which does not match selected policyholder ${rider.id} (${rider.name}). Flagged for manual verification.`;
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

  const approved =
    policy_is_active &&
    continuity_passed &&
    docVerified &&
    Number(rider.active_cover || 0) > 0;

  let aiSummary = "";
  if (!docVerified) {
    aiSummary = docSummary;
  } else if (!policy_is_active) {
    aiSummary = `Lifecycle gate blocked claim: Policy ${rider.id} is already ${rider.policy_status}.`;
  } else if (!continuity_passed) {
    aiSummary = `7-Day Micro-Ledger Continuity Gate flagged claim: ${continuityReason}`;
  } else if (normalizedType === "DEATH") {
    aiSummary = `${
      docSummary ? `${docSummary} ` : ""
    }Sec-39 Nominee KYC matched for ${beneficiary_name} (${rider.nominee_relation}). 7-day continuity passed (${trailing_7day_rides} ride(s)). Instant Term Life Death payout approved.`;
  } else {
    aiSummary = `${
      docSummary ? `${docSummary} ` : ""
    }100% Permanent Total Disability (PTD) verified. Surviving Policyholder KYC matched for ${beneficiary_name}. 7-day continuity passed (${trailing_7day_rides} ride(s)). Instant PTD payout approved.`;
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
      }
    : null;

  return {
    claim,
    ai_engine: document ? "browser-ocr-sandbox" : "ledger-kyc-check",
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
  };
}
