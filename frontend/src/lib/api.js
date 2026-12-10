import {
  downloadCoiCertificate,
  staticCompleteRide,
  staticGetActuarialMetrics,
  staticGetDashboard,
  staticGetHealth,
  staticGetRiderTransactions,
  staticGetWeatherPreview,
  staticOnboardVoice,
  staticParseClaimVoice,
  staticRunActuarialStressTest,
  staticSampleCertificateBlob,
  staticSampleKycFile,
  staticSimulateWhatsApp,
  staticVerifyClaim,
  staticVerifyCoiQr,
} from "@/lib/staticEngine";

export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL?.trim() || "/api"
).replace(/\/+$/, "");

function useStaticSandbox() {
  if (import.meta.env.VITE_STATIC_FALLBACK === "true") return true;
  if (typeof window !== "undefined" && window.location.hostname.endsWith(".github.io")) {
    return true;
  }
  return false;
}

export class ApiError extends Error {
  constructor(status, detail) {
    super(detail);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

async function requestJson(path, init) {
  const url = `${API_BASE_URL}${path}`;
  let response;
  try {
    response = await fetch(url, init);
  } catch (err) {
    const msg =
      err instanceof Error
        ? err.message
        : "Network error reaching SBI Life Sachet Kavach API";
    throw new ApiError(0, `Backend unreachable (${API_BASE_URL}): ${msg}`);
  }

  const contentType = response.headers.get("content-type") || "";
  const isJson = contentType.includes("application/json");

  if (!response.ok) {
    let detail = `Request failed (${response.status})`;
    if (isJson) {
      try {
        const body = await response.json();
        if (typeof body?.detail === "string") {
          detail = body.detail;
        } else if (Array.isArray(body?.detail) && body.detail.length > 0) {
          detail = body.detail
            .map((item) => item?.msg || JSON.stringify(item))
            .join("; ");
        } else if (typeof body?.message === "string") {
          detail = body.message;
        }
      } catch {
        // Fallback to HTTP status
      }
    } else {
      const text = await response.text().catch(() => "");
      if (text) detail = text.slice(0, 200);
    }
    throw new ApiError(response.status, detail);
  }

  return response.json();
}

export async function getHealth() {
  if (useStaticSandbox()) return staticGetHealth();
  return requestJson("/health");
}

export async function getDashboard() {
  if (useStaticSandbox()) return staticGetDashboard();
  return requestJson("/dashboard");
}

export async function getRiderTransactions(riderId) {
  if (useStaticSandbox()) return staticGetRiderTransactions(riderId);
  return requestJson(`/riders/${encodeURIComponent(riderId)}/transactions`);
}

export async function onboardVoice(payload) {
  if (useStaticSandbox()) return staticOnboardVoice(payload);
  return requestJson("/onboard-voice", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function completeRide(payload) {
  if (useStaticSandbox()) return staticCompleteRide(payload);
  return requestJson("/complete-ride", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function getWeatherPreview({ lat, lon, isRainOrNight, city }) {
  if (useStaticSandbox()) {
    return staticGetWeatherPreview({ lat, lon, isRainOrNight, city });
  }
  const params = new URLSearchParams({
    is_rain_or_night: String(Boolean(isRainOrNight)),
  });
  if (lat !== undefined && lat !== null) params.set("lat", String(lat));
  if (lon !== undefined && lon !== null) params.set("lon", String(lon));
  if (city?.trim()) params.set("city", city.trim());
  return requestJson(`/weather-preview?${params.toString()}`);
}

export async function fetchSampleCertificateBlob(
  riderId,
  claimType = "DEATH",
  incidentDate
) {
  const normalizedType =
    String(claimType || "DEATH").toUpperCase() === "PTD" ? "PTD" : "DEATH";
  if (useStaticSandbox()) {
    return staticSampleCertificateBlob(riderId, normalizedType, incidentDate);
  }
  const params = new URLSearchParams({
    rider_id: riderId,
    claim_type: normalizedType,
  });
  if (incidentDate && String(incidentDate).trim()) {
    params.set("incident_date", String(incidentDate).trim());
  }
  const url = `${API_BASE_URL}/sample-certificate?${params.toString()}`;
  let response;
  try {
    response = await fetch(url);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Network error";
    throw new ApiError(0, `Unable to fetch sample certificate: ${msg}`);
  }
  if (!response.ok) {
    throw new ApiError(response.status, `Failed to load sample certificate (${response.status})`);
  }
  return response.blob();
}

export { downloadCoiCertificate };

export async function getActuarialMetrics() {
  if (useStaticSandbox()) return staticGetActuarialMetrics();
  return requestJson("/actuarial/metrics");
}

export async function runActuarialStressTest(payload) {
  if (useStaticSandbox()) return staticRunActuarialStressTest(payload);
  return requestJson("/actuarial/stress-test", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function getCoiPdfUrl(riderId) {
  return `${API_BASE_URL}/riders/${encodeURIComponent(String(riderId || ""))}/coi.pdf`;
}

export async function downloadRiderCoi(rider) {
  const riderObj = typeof rider === "string" ? { id: rider } : rider;
  const riderId = riderObj?.id;
  if (!riderId) {
    throw new ApiError(400, "Rider ID is required to download Certificate of Insurance.");
  }

  if (useStaticSandbox()) {
    return downloadCoiCertificate(riderObj);
  }

  const url = getCoiPdfUrl(riderId);
  let response;
  try {
    response = await fetch(url);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Network error";
    throw new ApiError(0, `Unable to download COI PDF: ${msg}`);
  }
  if (!response.ok) {
    throw new ApiError(response.status, `Failed to download COI PDF (${response.status})`);
  }

  const blob = await response.blob();
  const filename = `SBI-Life-Sachet-Kavach-COI-${riderId}.pdf`;
  if (typeof document !== "undefined" && typeof URL !== "undefined") {
    const objUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = objUrl;
    link.download = filename;
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(objUrl), 1200);
  }
  return {
    filename,
    mode: "live-pdf",
    rider_id: riderId,
  };
}

export async function verifyCoiQr(riderId, sig) {
  if (useStaticSandbox()) return staticVerifyCoiQr(riderId, sig);
  const params = new URLSearchParams({
    rider_id: String(riderId || ""),
  });
  if (sig !== undefined && sig !== null && String(sig).trim()) {
    params.set("sig", String(sig).trim());
  }
  return requestJson(`/coi/verify?${params.toString()}`);
}

export async function simulateWhatsApp(payload) {
  if (useStaticSandbox()) return staticSimulateWhatsApp(payload);
  return requestJson("/whatsapp/simulate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function parseClaimVoice(payload) {
  if (useStaticSandbox()) return staticParseClaimVoice(payload);
  return requestJson("/parse-claim-voice", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function fetchSampleKycFile(riderId) {
  if (useStaticSandbox()) return staticSampleKycFile(riderId);
  const params = new URLSearchParams({
    rider_id: String(riderId || "RIDER-101"),
  });
  const url = `${API_BASE_URL}/sample-kyc?${params.toString()}`;
  let response;
  try {
    response = await fetch(url);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Network error";
    throw new ApiError(0, `Unable to fetch sample nominee KYC: ${msg}`);
  }
  if (!response.ok) {
    throw new ApiError(response.status, `Failed to load sample nominee KYC (${response.status})`);
  }
  const blob = await response.blob();
  return new File([blob], "sample-nominee-kyc.png", {
    type: blob.type || "image/png",
  });
}

export async function verifyClaim({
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
  const normalizedType =
    String(claimType || "DEATH").toUpperCase() === "PTD" ? "PTD" : "DEATH";
  const resolvedDoc = documentFile ?? document;
  const resolvedKyc = kycDocumentFile ?? kycDocument;

  if (useStaticSandbox()) {
    return staticVerifyClaim({
      riderId,
      claimType: normalizedType,
      incidentDate,
      documentFile: resolvedDoc,
      kycDocumentFile: resolvedKyc,
      upiVpa,
      claimVoiceTranscript,
    });
  }
  const formData = new FormData();
  formData.append("rider_id", riderId);
  formData.append("claim_type", normalizedType);
  if (incidentDate && String(incidentDate).trim()) {
    formData.append("incident_date", String(incidentDate).trim());
  }
  if (resolvedDoc) {
    formData.append("document", resolvedDoc);
  }
  if (resolvedKyc) {
    formData.append("kyc_document", resolvedKyc);
  }
  if (upiVpa && String(upiVpa).trim()) {
    formData.append("upi_vpa", String(upiVpa).trim());
  }
  if (claimVoiceTranscript && String(claimVoiceTranscript).trim()) {
    formData.append("claim_voice_transcript", String(claimVoiceTranscript).trim());
  }
  return requestJson("/verify-claim", {
    method: "POST",
    body: formData,
  });
}
