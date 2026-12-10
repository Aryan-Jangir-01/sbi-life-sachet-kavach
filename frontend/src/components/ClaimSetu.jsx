import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  BadgeCheck,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  FileCheck2,
  FileImage,
  Fingerprint,
  HeartHandshake,
  Landmark,
  Loader2,
  Mic,
  MicOff,
  Receipt,
  ScanFace,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UploadCloud,
  UserCheck,
  Wallet,
  X,
} from "lucide-react";
import {
  fetchSampleCertificateBlob,
  fetchSampleKycFile,
  parseClaimVoice,
  verifyClaim,
} from "@/lib/api";
import { cn, formatINR, formatShortDateTime } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";

const CLAIM_TYPES = [
  {
    id: "DEATH",
    title: "Term Life Mortality (Death)",
    badge: "DEATH",
    beneficiaryType: "Nominee",
    docLabel: "Municipal Death Certificate",
  },
  {
    id: "PTD",
    title: "100% Permanent Total Disability (PTD)",
    badge: "PTD",
    beneficiaryType: "Policyholder",
    docLabel: "Medical Board 100% PTD Certificate",
  },
];

const CLAIM_VOICE_LANGUAGES = [
  { code: "hi-IN", speechLang: "hi-IN", label: "Hindi (हिंदी)" },
  { code: "hinglish", speechLang: "hi-IN", label: "Hinglish" },
  { code: "ta-IN", speechLang: "ta-IN", label: "Tamil (தமிழ்)" },
  { code: "mr-IN", speechLang: "mr-IN", label: "Marathi (मराठी)" },
  { code: "en-IN", speechLang: "en-IN", label: "English (India)" },
];

const UPI_VPA_REGEX = /^[a-z0-9][a-z0-9._-]{1,63}@[a-z0-9][a-z0-9.-]{1,31}$/i;

function suggestBeneficiaryUpiVpa(rider, claimType) {
  if (!rider) {
    return claimType === "PTD" ? "ramesh.rider@okicici" : "sunita.devi@okaxis";
  }
  const targetName =
    claimType === "PTD" ? rider.name : rider.nominee_name;
  const slug = String(targetName || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, ".")
    .replace(/^\.+|\.+$/g, "");
  if (!slug) {
    return claimType === "PTD" ? "ramesh.rider@okicici" : "sunita.devi@okaxis";
  }
  return claimType === "PTD" ? `${slug}@okicici` : `${slug}@okaxis`;
}

export function ClaimSetu({
  riders,
  claims,
  selectedRider,
  backendOnline,
  onSelectRider,
  onDataChanged,
}) {
  const [claimType, setClaimType] = useState("DEATH");
  const [incidentDate, setIncidentDate] = useState("");
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [dragActive, setDragActive] = useState(false);

  const [loadingSample, setLoadingSample] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [pipelineStep, setPipelineStep] = useState(0);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);

  const [voiceOpen, setVoiceOpen] = useState(true);
  const [voiceLang, setVoiceLang] = useState("hinglish");
  const [voiceTranscript, setVoiceTranscript] = useState("");
  const [voiceSummary, setVoiceSummary] = useState("");
  const [voiceParsedInfo, setVoiceParsedInfo] = useState(null);
  const [isListening, setIsListening] = useState(false);
  const [speechError, setSpeechError] = useState(null);
  const [parsingVoice, setParsingVoice] = useState(false);

  const [kycFile, setKycFile] = useState(null);
  const [kycPreviewUrl, setKycPreviewUrl] = useState(null);
  const [loadingSampleKyc, setLoadingSampleKyc] = useState(false);

  const [upiVpa, setUpiVpa] = useState("");

  const fileInputRef = useRef(null);
  const kycInputRef = useRef(null);
  const recognitionRef = useRef(null);
  const pipelineTimersRef = useRef([]);

  const speechSupported = useMemo(() => {
    if (typeof window === "undefined") return false;
    return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
  }, []);

  const clearPipelineTimers = useCallback(() => {
    pipelineTimersRef.current.forEach((id) => window.clearTimeout(id));
    pipelineTimersRef.current = [];
  }, []);

  useEffect(() => {
    return () => {
      clearPipelineTimers();
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore speech cleanup errors
      }
    };
  }, [clearPipelineTimers]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  useEffect(() => {
    return () => {
      if (kycPreviewUrl) URL.revokeObjectURL(kycPreviewUrl);
    };
  }, [kycPreviewUrl]);

  const setFileWithPreview = useCallback((file) => {
    const nextUrl = file ? URL.createObjectURL(file) : null;
    setSelectedFile(file);
    setResult(null);
    setError(null);
    setPreviewUrl(nextUrl);
  }, []);

  const setKycWithPreview = useCallback((file) => {
    const nextUrl = file ? URL.createObjectURL(file) : null;
    setKycFile(file);
    setResult(null);
    setError(null);
    setKycPreviewUrl(nextUrl);
  }, []);

  useEffect(() => {
    clearPipelineTimers();
    setResult(null);
    setError(null);
    setPipelineStep(0);
  }, [selectedRider?.id, clearPipelineTimers]);

  const handleClaimTypeChange = (nextType) => {
    setClaimType(nextType);
    setError(null);
    setResult(null);
  };

  const handleFileInputChange = (e) => {
    const file = e.target.files?.[0] ?? null;
    if (file) setFileWithPreview(file);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0] ?? null;
    if (file) setFileWithPreview(file);
  };

  const buildSampleFilename = (riderId, type) =>
    type === "PTD" ? `sample_ptd_${riderId}.png` : `sample_death_${riderId}.png`;

  const handleLoadSampleCertificate = async (forRiderId, overrideType) => {
    const targetId = forRiderId || selectedRider?.id;
    const targetType = overrideType || claimType;
    if (!targetId) return;
    setLoadingSample(true);
    setError(null);
    try {
      const blob = await fetchSampleCertificateBlob(
        targetId,
        targetType,
        incidentDate || undefined
      );
      const sampleFile = new File([blob], buildSampleFilename(targetId, targetType), {
        type: "image/png",
      });
      setFileWithPreview(sampleFile);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : `Could not load sample ${targetType} certificate.`
      );
    } finally {
      setLoadingSample(false);
    }
  };

  const handleLoadSampleKyc = async () => {
    const targetId = selectedRider?.id;
    if (!targetId || loadingSampleKyc) return;
    setLoadingSampleKyc(true);
    setError(null);
    try {
      const sampleKyc = await fetchSampleKycFile(targetId);
      setKycWithPreview(sampleKyc);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not load sample nominee KYC proof."
      );
    } finally {
      setLoadingSampleKyc(false);
    }
  };

  const handleKycInputChange = (e) => {
    const file = e.target.files?.[0] ?? null;
    if (file) setKycWithPreview(file);
  };

  const handleParseVoiceTranscript = async (overrideTranscript, overrideLang) => {
    const textToParse = (
      overrideTranscript !== undefined ? overrideTranscript : voiceTranscript
    ).trim();
    const langToUse = overrideLang || voiceLang;
    if (!textToParse) {
      setSpeechError("Speak or enter a claim intake transcript first.");
      return;
    }
    setSpeechError(null);
    setParsingVoice(true);
    try {
      const parsed = await parseClaimVoice({
        transcript: textToParse,
        language: langToUse,
      });
      const resolvedType =
        String(parsed?.claim_type || "DEATH").toUpperCase() === "PTD"
          ? "PTD"
          : "DEATH";
      setClaimType(resolvedType);
      if (parsed?.incident_date) {
        setIncidentDate(parsed.incident_date);
      }
      setVoiceSummary(parsed?.summary || "");
      setVoiceParsedInfo(parsed);
      setResult(null);
      setError(null);
    } catch (err) {
      setSpeechError(
        err instanceof Error
          ? err.message
          : "Could not parse voice claim transcript."
      );
    } finally {
      setParsingVoice(false);
    }
  };

  const handleToggleVoiceMic = () => {
    setSpeechError(null);
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }
    const RecognitionCtor =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!RecognitionCtor) {
      setSpeechError(
        "Browser Web Speech microphone unavailable. Use a 1-click voice sample or type below."
      );
      return;
    }

    try {
      const recognition = new RecognitionCtor();
      const langMeta =
        CLAIM_VOICE_LANGUAGES.find((item) => item.code === voiceLang) ||
        CLAIM_VOICE_LANGUAGES[0];
      recognition.lang = langMeta.speechLang;
      recognition.continuous = false;
      recognition.interimResults = true;

      let latestTranscript = "";
      recognition.onresult = (event) => {
        const combined = Array.from(event.results)
          .map((item) => item[0]?.transcript || "")
          .join(" ")
          .trim();
        if (combined) {
          latestTranscript = combined;
          setVoiceTranscript(combined);
        }
      };

      recognition.onerror = (event) => {
        setSpeechError(
          `Microphone error (${event.error}). You can edit the transcript or click a sample below.`
        );
        setIsListening(false);
      };

      recognition.onend = () => {
        setIsListening(false);
        if (latestTranscript.trim()) {
          void handleParseVoiceTranscript(latestTranscript, voiceLang);
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
      setIsListening(true);
    } catch (err) {
      setSpeechError(
        err instanceof Error ? err.message : "Could not start voice intake microphone."
      );
      setIsListening(false);
    }
  };

  const handleVerifyClaim = async (overrideFile) => {
    if (!selectedRider) return;
    const fileToSend = overrideFile !== undefined ? overrideFile : selectedFile;
    const trimmedVpa = upiVpa.trim();
    const trimmedVoice = voiceTranscript.trim();

    clearPipelineTimers();
    setSubmitting(true);
    setResult(null);
    setError(null);
    setPipelineStep(1);

    pipelineTimersRef.current = [
      window.setTimeout(() => setPipelineStep(2), 260),
      window.setTimeout(() => setPipelineStep(3), 540),
      window.setTimeout(() => setPipelineStep(4), 820),
    ];

    try {
      const minAnimDelay = new Promise((resolve) => window.setTimeout(resolve, 960));
      const [res] = await Promise.all([
        verifyClaim({
          riderId: selectedRider.id,
          claimType,
          incidentDate: incidentDate || undefined,
          document: fileToSend,
          documentFile: fileToSend,
          kycDocumentFile: kycFile || undefined,
          upiVpa: trimmedVpa || undefined,
          claimVoiceTranscript: trimmedVoice || undefined,
        }),
        minAnimDelay,
      ]);
      clearPipelineTimers();
      setPipelineStep(4);
      setResult(res);
      await Promise.resolve(onDataChanged?.());
    } catch (err) {
      clearPipelineTimers();
      setPipelineStep(0);
      setError(err instanceof Error ? err.message : "Claim verification failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleOneClickSampleAndSubmit = async () => {
    if (!selectedRider) return;
    setLoadingSample(true);
    setError(null);
    try {
      const blob = await fetchSampleCertificateBlob(
        selectedRider.id,
        claimType,
        incidentDate || undefined
      );
      const sampleFile = new File(
        [blob],
        buildSampleFilename(selectedRider.id, claimType),
        { type: "image/png" }
      );
      setFileWithPreview(sampleFile);
      setLoadingSample(false);
      await handleVerifyClaim(sampleFile);
    } catch (err) {
      setLoadingSample(false);
      setError(
        err instanceof Error ? err.message : "Could not verify sample certificate."
      );
    }
  };

  const activeTypeMeta =
    CLAIM_TYPES.find((item) => item.id === claimType) || CLAIM_TYPES[0];
  const oppositeClaimType = claimType === "DEATH" ? "PTD" : "DEATH";
  const otherRiderForMismatch = riders.find((r) => r.id !== selectedRider?.id);
  const riderClaims = claims.filter((c) => c.rider_id === selectedRider?.id);
  const isSettledRider =
    String(selectedRider?.policy_status || "").toUpperCase() === "CLAIM_SETTLED";

  const expectedBeneficiaryName = selectedRider
    ? claimType === "DEATH"
      ? `${selectedRider.nominee_name} (${selectedRider.nominee_relation})`
      : `${selectedRider.name} (Self • Surviving Policyholder)`
    : "Select a rider below";

  const isApproved = Boolean(
    result?.claim?.status?.toUpperCase().includes("APPROVED")
  );
  const audit = result?.continuity_audit || null;
  const forensic = result?.forensic_report || null;
  const resolvedClaimType = String(
    result?.claim?.claim_type || claimType
  ).toUpperCase();
  const resolvedBeneficiaryName =
    result?.upi_receipt?.beneficiary_name ||
    result?.claim?.beneficiary_name ||
    (resolvedClaimType === "PTD"
      ? result?.claim?.rider_name
      : result?.claim?.nominee_name);
  const resolvedBeneficiaryRole =
    result?.upi_receipt?.beneficiary_role ||
    (resolvedClaimType === "PTD"
      ? "Surviving Policyholder"
      : `Nominee (${selectedRider?.nominee_relation || "Sec-39"})`);
  const resolvedPolicyStatus =
    result?.policy_status ||
    (isApproved ? "CLAIM_SETTLED" : selectedRider?.policy_status || "ACTIVE");

  const aiText = String(result?.claim?.ai_verification || "");
  const docRejectedSignal =
    /(mismatch|does not match|different|partial|invalid|fake|unverified|rejected|cross-type|not match|manual verification|could not verify)/i.test(
      aiText
    );
  const forensicTamperFlags = Array.isArray(forensic?.tamper_flags)
    ? forensic.tamper_flags
    : [];
  const primaryDocTamperFlag = forensicTamperFlags.some((flag) =>
    /(primary claim certificate|primary certificate|cross-type certificate|policyholder mismatch|sub-100% disability)/i.test(
      String(flag)
    )
  );
  const kycOrVpaTamperFlag = forensicTamperFlags.some((flag) =>
    /(kyc|penny-drop|vpa|beneficiary)/i.test(String(flag))
  );
  const step1Passed = result
    ? isApproved ||
      (forensic
        ? Number(forensic.document_integrity_score ?? 0) >= 60 &&
          !primaryDocTamperFlag
        : Boolean(audit && audit.continuity_passed === false && !docRejectedSignal))
    : false;
  const step2Passed = result
    ? isApproved ||
      (forensic
        ? Boolean(forensic.penny_drop_verified) &&
          Number(forensic.identity_match_score ?? 0) >= 60 &&
          !kycOrVpaTamperFlag &&
          step1Passed
        : step1Passed)
    : false;
  const step3Passed = result
    ? audit
      ? Boolean(audit.continuity_passed)
      : isApproved
    : false;
  const step4Passed = result ? isApproved : false;

  const suggestedVpa = suggestBeneficiaryUpiVpa(selectedRider, claimType);
  const cleanedVpaInput = upiVpa.trim();
  const isVpaFormatValid =
    cleanedVpaInput.length === 0 ? null : UPI_VPA_REGEX.test(cleanedVpaInput);

  const sampleVoiceDeathTranscript = `Mere pati ${
    selectedRider?.name || "Ramesh Kumar"
  } ka kal dehaant ho gaya, humein Term Life Death claim darj karna hai.`;
  const sampleVoicePtdTranscript = `${
    selectedRider?.name || "Ramesh Kumar"
  } ko kal 100% permanent total disability (PTD) paralysis ho gaya hai, PTD claim submit karna hai.`;

  const pipelineSteps = [
    {
      num: 1,
      title: "Gemini Vision OCR & Document Check",
      subtitle: `${resolvedClaimType} certificate & policyholder identity match`,
      passed: step1Passed,
      icon: FileCheck2,
    },
    {
      num: 2,
      title: "Beneficiary & Sec-39 KYC Match",
      subtitle:
        resolvedClaimType === "PTD"
          ? `Surviving Policyholder: ${resolvedBeneficiaryName || "Rider"}`
          : `Nominee: ${resolvedBeneficiaryName || "Nominee"}`,
      passed: step2Passed,
      icon: UserCheck,
    },
    {
      num: 3,
      title: "Strict 7-Day Micro-Ledger Continuity Audit",
      subtitle: "Trailing 7-day rides, premium > ₹0 & policy ACTIVE check",
      passed: step3Passed,
      icon: ShieldCheck,
    },
    {
      num: 4,
      title: "Instant Settlement & UPI/IMPS Receipt",
      subtitle: isApproved
        ? "NPCI IMPS / UPI voucher issued & policy transitioned to CLAIM_SETTLED"
        : "Adjudication gate decision & payout hold controls",
      passed: step4Passed,
      icon: Receipt,
    },
  ];

  return (
    <div className="space-y-6">
      {/* HERO BANNER */}
      <div className="rounded-2xl border border-indigo-200/80 bg-gradient-to-r from-[#0F1E46] via-[#1E3A8A] to-[#0F1E46] p-5 text-white shadow-md">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-400/20 text-emerald-300 ring-1 ring-emerald-300/40">
              <HeartHandshake className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-extrabold tracking-tight">
                  Claim Setu — Term Life &amp; 100% PTD Instant Settlement
                </h2>
                <Badge className="border-emerald-300/40 bg-emerald-500/20 text-emerald-200">
                  Gemini Vision + 7-Day Continuity Gate
                </Badge>
              </div>
              <p className="mt-1 text-xs text-indigo-100 sm:text-sm">
                Strictly Term Life Mortality (Death) &amp; 100% Permanent Total
                Disability (PTD) protection. Upload a {activeTypeMeta.docLabel} or
                run ledger KYC audit for instant IMPS/UPI payout.
              </p>
            </div>
          </div>

          <div className="shrink-0 rounded-xl border border-white/15 bg-white/10 px-4 py-2.5 text-xs backdrop-blur-sm">
            <p className="text-indigo-200">
              {claimType === "DEATH"
                ? "Beneficiary (Sec-39 Nominee)"
                : "Beneficiary (Surviving Policyholder)"}
            </p>
            <p className="mt-0.5 font-bold text-white">{expectedBeneficiaryName}</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* LEFT COLUMN: CLAIM SUBMISSION */}
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <UploadCloud className="h-4 w-4 text-[#1E3A8A]" />
              Submit Term Life / 100% PTD Claim
            </CardTitle>
            <CardDescription>
              Choose claim protection category, select rider, and verify certificate
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            {/* VERNACULAR VOICE CLAIM INTAKE BAR */}
            <div className="rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-indigo-50/80 via-white to-emerald-50/40 p-3">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setVoiceOpen((prev) => !prev)}
                  className="flex flex-1 items-center gap-2 text-left"
                >
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#0F1E46] text-white">
                    <Mic className="h-3.5 w-3.5 text-emerald-300" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-bold text-[#0F1E46]">
                        Vernacular Voice Claim Intake
                      </span>
                      <Badge variant="default" className="text-[10px]">
                        AI Auto-Fill
                      </Badge>
                    </div>
                    <p className="truncate text-[10px] text-slate-500">
                      Speak or tap sample in Hindi, Hinglish, Tamil, Marathi, or English
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  aria-label="Toggle Vernacular Voice Claim Intake"
                  onClick={() => setVoiceOpen((prev) => !prev)}
                  className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50"
                >
                  {voiceOpen ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>

              {voiceOpen && (
                <div className="mt-3 space-y-2.5 border-t border-indigo-100 pt-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={voiceLang}
                      onChange={(e) => setVoiceLang(e.target.value)}
                      disabled={submitting || parsingVoice}
                      aria-label="Claim Voice Language"
                      className="h-8 flex-1 rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 focus:border-[#1E3A8A] focus:outline-none"
                    >
                      {CLAIM_VOICE_LANGUAGES.map((langOpt) => (
                        <option key={langOpt.code} value={langOpt.code}>
                          {langOpt.label}
                        </option>
                      ))}
                    </select>

                    <Button
                      type="button"
                      size="sm"
                      variant={isListening ? "danger" : "primary"}
                      disabled={submitting || parsingVoice}
                      onClick={handleToggleVoiceMic}
                      className={cn("h-8 shrink-0 px-3", isListening && "animate-pulse")}
                    >
                      {isListening ? (
                        <>
                          <MicOff className="h-3.5 w-3.5" />
                          Stop
                        </>
                      ) : (
                        <>
                          <Mic className="h-3.5 w-3.5" />
                          {speechSupported ? "Speak Claim" : "Mic"}
                        </>
                      )}
                    </Button>

                    <Button
                      type="button"
                      size="sm"
                      variant="emerald"
                      disabled={
                        submitting || parsingVoice || !voiceTranscript.trim() || !backendOnline
                      }
                      onClick={() => void handleParseVoiceTranscript()}
                      className="h-8 shrink-0"
                    >
                      {parsingVoice ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" />
                      )}
                      Auto-Fill
                    </Button>
                  </div>

                  <textarea
                    rows={2}
                    value={voiceTranscript}
                    disabled={submitting || parsingVoice}
                    onChange={(e) => setVoiceTranscript(e.target.value)}
                    placeholder="Speak or paste vernacular incident statement (e.g., 'Mere pati ka kal dehaant ho gaya...' or '100% PTD paralysis...')"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#1E3A8A] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/15"
                  />

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={submitting || parsingVoice || !backendOnline}
                      onClick={() => {
                        setVoiceLang("hinglish");
                        setVoiceTranscript(sampleVoiceDeathTranscript);
                        void handleParseVoiceTranscript(
                          sampleVoiceDeathTranscript,
                          "hinglish"
                        );
                      }}
                      className="rounded-full border border-indigo-200 bg-white px-2.5 py-1 text-[10px] font-semibold text-[#0F1E46] transition-colors hover:bg-indigo-50 disabled:opacity-50"
                    >
                      1-Click Death Voice Sample
                    </button>
                    <button
                      type="button"
                      disabled={submitting || parsingVoice || !backendOnline}
                      onClick={() => {
                        setVoiceLang("hinglish");
                        setVoiceTranscript(sampleVoicePtdTranscript);
                        void handleParseVoiceTranscript(
                          sampleVoicePtdTranscript,
                          "hinglish"
                        );
                      }}
                      className="rounded-full border border-emerald-200 bg-white px-2.5 py-1 text-[10px] font-semibold text-[#059669] transition-colors hover:bg-emerald-50 disabled:opacity-50"
                    >
                      1-Click 100% PTD Voice Sample
                    </button>
                  </div>

                  {speechError && (
                    <p className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800">
                      {speechError}
                    </p>
                  )}

                  {voiceSummary && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-2.5 text-[11px] text-emerald-950">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="font-bold text-[#059669]">
                          Parsed Claim Summary
                        </span>
                        <div className="flex items-center gap-1">
                          {voiceParsedInfo?.claim_type && (
                            <Badge
                              variant={
                                voiceParsedInfo.claim_type === "PTD" ? "emerald" : "navy"
                              }
                              className="text-[10px]"
                            >
                              {voiceParsedInfo.claim_type}
                            </Badge>
                          )}
                          {voiceParsedInfo?.incident_date && (
                            <Badge variant="outline" className="font-mono text-[10px]">
                              {voiceParsedInfo.incident_date}
                            </Badge>
                          )}
                          {voiceParsedInfo?.ai_engine && (
                            <Badge variant="default" className="font-mono text-[10px]">
                              {voiceParsedInfo.ai_engine}
                            </Badge>
                          )}
                        </div>
                      </div>
                      <p className="mt-1 text-slate-700">{voiceSummary}</p>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* CLAIM TYPE SWITCHER */}
            <div>
              <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                Protection Claim Category
              </span>
              <div
                role="radiogroup"
                aria-label="Claim Protection Category"
                className="grid grid-cols-1 gap-2 sm:grid-cols-2"
              >
                {CLAIM_TYPES.map((item) => {
                  const active = claimType === item.id;
                  const targetPerson = selectedRider
                    ? item.id === "DEATH"
                      ? selectedRider.nominee_name
                      : selectedRider.name
                    : item.beneficiaryType;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      disabled={submitting}
                      onClick={() => handleClaimTypeChange(item.id)}
                      className={cn(
                        "rounded-xl border p-2.5 text-left transition-all disabled:cursor-not-allowed disabled:opacity-60",
                        active
                          ? "border-[#0F1E46] bg-[#0F1E46] text-white shadow-sm ring-2 ring-[#1E3A8A]/20"
                          : "border-slate-200 bg-slate-50/80 text-slate-800 hover:border-indigo-300 hover:bg-indigo-50/40"
                      )}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-xs font-bold leading-tight">
                          {item.title}
                        </span>
                        <span
                          className={cn(
                            "rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold",
                            active
                              ? "bg-emerald-400/20 text-emerald-200"
                              : "bg-slate-200 text-slate-700"
                          )}
                        >
                          {item.badge}
                        </span>
                      </div>
                      <p
                        className={cn(
                          "mt-1 text-[11px]",
                          active ? "text-indigo-200" : "text-slate-500"
                        )}
                      >
                        Beneficiary: {item.beneficiaryType} ({targetPerson})
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* RIDER SELECT + INCIDENT DATE */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="claim-rider-select"
                  className="mb-1.5 block text-xs font-semibold text-slate-700"
                >
                  Policyholder &amp; Rider ID
                </label>
                <select
                  id="claim-rider-select"
                  value={selectedRider?.id || ""}
                  onChange={(e) => onSelectRider(e.target.value)}
                  disabled={riders.length === 0 || submitting}
                  className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900 focus:border-[#1E3A8A] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/15 disabled:opacity-60"
                >
                  {riders.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} • {r.id} (
                      {String(r.policy_status || "").toUpperCase() === "CLAIM_SETTLED"
                        ? "SETTLED"
                        : `Nominee: ${r.nominee_name}`}
                      )
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="claim-incident-date"
                  className="mb-1.5 flex items-center justify-between text-xs font-semibold text-slate-700"
                >
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5 text-[#1E3A8A]" />
                    {claimType === "DEATH"
                      ? "Date of Passing (Optional)"
                      : "Incident Date (Optional)"}
                  </span>
                  {incidentDate && (
                    <button
                      type="button"
                      onClick={() => setIncidentDate("")}
                      className="text-[10px] font-medium text-indigo-700 hover:underline"
                    >
                      Reset
                    </button>
                  )}
                </label>
                <Input
                  id="claim-incident-date"
                  type="date"
                  value={incidentDate}
                  disabled={submitting}
                  onChange={(e) => setIncidentDate(e.target.value)}
                  className="text-xs"
                />
              </div>
            </div>

            {selectedRider && (
              <div className="grid grid-cols-3 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                <div>
                  <span className="text-[10px] font-semibold uppercase text-slate-400">
                    {claimType === "DEATH" ? "Nominee" : "Policyholder"}
                  </span>
                  <p className="truncate font-bold text-[#0F1E46]">
                    {claimType === "DEATH"
                      ? `${selectedRider.nominee_name} (${selectedRider.nominee_relation})`
                      : selectedRider.name}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] font-semibold uppercase text-slate-400">
                    Term &amp; PTD Cover
                  </span>
                  <p className="font-bold text-[#059669]">
                    {formatINR(selectedRider.active_cover)}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] font-semibold uppercase text-slate-400">
                    Policy Status
                  </span>
                  <div className="mt-0.5">
                    <Badge
                      variant={isSettledRider ? "amber" : "emerald"}
                      className="text-[10px]"
                    >
                      {isSettledRider ? "CLAIM SETTLED" : selectedRider.policy_status}
                    </Badge>
                  </div>
                </div>
              </div>
            )}

            {isSettledRider && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900">
                <strong>Policy Already Settled:</strong> {selectedRider?.id} has
                status <span className="font-mono font-bold">CLAIM_SETTLED</span>.
                Submitting another claim demonstrates the duplicate-payout continuity
                gate block.
              </div>
            )}

            {/* CERTIFICATE UPLOAD DROPZONE */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              className={cn(
                "cursor-pointer rounded-2xl border-2 border-dashed p-5 text-center transition-all",
                dragActive
                  ? "border-[#1E3A8A] bg-indigo-50/70"
                  : "border-slate-300 bg-slate-50/70 hover:border-[#1E3A8A]/60 hover:bg-indigo-50/30"
              )}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={handleFileInputChange}
              />

              {previewUrl ? (
                <div className="space-y-2.5">
                  <img
                    src={previewUrl}
                    alt={`Uploaded ${claimType} Certificate Preview`}
                    className="mx-auto max-h-52 rounded-xl border border-slate-200 object-contain shadow-sm"
                  />
                  <div className="flex items-center justify-center gap-2 text-xs font-semibold text-[#0F1E46]">
                    <FileImage className="h-4 w-4 text-emerald-600" />
                    <span className="max-w-[220px] truncate">{selectedFile?.name}</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setFileWithPreview(null);
                      }}
                      className="rounded-full p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                      title="Remove selected file"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Click or drag another image to replace
                  </p>
                </div>
              ) : (
                <div className="space-y-2 py-2">
                  <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-100 text-[#1E3A8A]">
                    <UploadCloud className="h-5 w-5" />
                  </div>
                  <p className="text-sm font-semibold text-[#0F1E46]">
                    Drop {activeTypeMeta.docLabel} here
                  </p>
                  <p className="text-xs text-slate-500">
                    Supports PNG, JPG, WEBP up to 5 MB (optional for ledger KYC demo)
                  </p>
                </div>
              )}
            </div>

            {/* SECONDARY NOMINEE KYC DOCUMENT UPLOAD (OPTIONAL) */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="flex items-center gap-1.5 text-xs font-bold text-[#0F1E46]">
                    <ScanFace className="h-3.5 w-3.5 text-[#1E3A8A]" />
                    Secondary Nominee / Sec-39 KYC Document (Optional)
                  </p>
                  <p className="text-[10px] text-slate-500">
                    Cross-check Aadhaar / e-KYC alongside primary {activeTypeMeta.docLabel}
                  </p>
                </div>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!selectedRider || loadingSampleKyc || submitting || !backendOnline}
                  onClick={() => void handleLoadSampleKyc()}
                  className="h-8 border-emerald-300 bg-white text-[11px] font-semibold text-[#059669] hover:bg-emerald-50"
                >
                  {loadingSampleKyc ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <UserCheck className="h-3.5 w-3.5" />
                  )}
                  Load Sample Nominee KYC
                </Button>
              </div>

              <input
                ref={kycInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={handleKycInputChange}
              />

              {kycPreviewUrl ? (
                <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-white p-2.5">
                  <img
                    src={kycPreviewUrl}
                    alt="Nominee KYC Preview"
                    className="h-14 w-20 shrink-0 rounded-lg border border-slate-200 object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold text-[#0F1E46]">
                      {kycFile?.name}
                    </p>
                    <p className="text-[10px] text-emerald-700">
                      Ready for dual-document forensic KYC cross-check
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setKycWithPreview(null)}
                    className="rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    title="Remove nominee KYC document"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => kycInputRef.current?.click()}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-white px-3 py-2.5 text-xs font-medium text-slate-600 transition-colors hover:border-[#1E3A8A]/60 hover:bg-indigo-50/30 disabled:opacity-50"
                >
                  <UploadCloud className="h-4 w-4 text-[#1E3A8A]" />
                  Upload Nominee KYC Image or click &ldquo;Load Sample Nominee KYC&rdquo;
                </button>
              )}
            </div>

            {/* BENEFICIARY UPI VPA INPUT & NPCI PENNY-DROP INDICATOR */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="claim-upi-vpa"
                  className="flex items-center gap-1.5 text-xs font-bold text-[#0F1E46]"
                >
                  <Wallet className="h-3.5 w-3.5 text-[#059669]" />
                  Beneficiary UPI VPA (Optional — NPCI Penny-Drop)
                </label>

                {result?.forensic_report ? (
                  <Badge
                    variant={
                      result.forensic_report.penny_drop_verified ? "emerald" : "amber"
                    }
                    className="text-[10px]"
                  >
                    {result.forensic_report.penny_drop_verified
                      ? "NPCI Penny-Drop Verified"
                      : "NPCI Penny-Drop Mismatch"}
                  </Badge>
                ) : isVpaFormatValid === true ? (
                  <Badge variant="emerald" className="text-[10px]">
                    VPA Format Valid • Penny-Drop Ready
                  </Badge>
                ) : isVpaFormatValid === false ? (
                  <Badge variant="amber" className="text-[10px]">
                    Invalid VPA (expected handle@bank)
                  </Badge>
                ) : (
                  <Badge variant="muted" className="text-[10px]">
                    NPCI IMPS / UPI Rail
                  </Badge>
                )}
              </div>

              <div className="flex items-center gap-2">
                <Input
                  id="claim-upi-vpa"
                  type="text"
                  value={upiVpa}
                  disabled={submitting}
                  onChange={(e) => {
                    setUpiVpa(e.target.value);
                    setResult(null);
                  }}
                  placeholder={
                    claimType === "PTD"
                      ? "e.g., ramesh.rider@okicici"
                      : "e.g., sunita.devi@okaxis"
                  }
                  className="h-9 flex-1 font-mono text-xs"
                />
                {cleanedVpaInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setUpiVpa("");
                      setResult(null);
                      setError(null);
                    }}
                    className="rounded-lg border border-slate-200 bg-white p-2 text-slate-400 hover:text-slate-700"
                    title="Clear UPI VPA"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setUpiVpa(suggestedVpa);
                    setResult(null);
                    setError(null);
                  }}
                  className="rounded-full border border-emerald-200 bg-white px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#059669] transition-colors hover:bg-emerald-50"
                >
                  Prefill VPA: {suggestedVpa}
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setUpiVpa("fraud.mismatch@upi");
                    setResult(null);
                    setError(null);
                  }}
                  className="rounded-full border border-amber-200 bg-white px-2.5 py-0.5 font-mono text-[10px] font-semibold text-amber-800 transition-colors hover:bg-amber-50"
                >
                  Test Mismatch: fraud.mismatch@upi
                </button>
              </div>
            </div>

            {/* JUDGE DEMO SHORTCUTS */}
            <div className="space-y-2 rounded-xl border border-indigo-200/80 bg-indigo-50/50 p-3">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A8A]">
                  Judge Demo Shortcuts ({claimType})
                </p>
                <Badge variant="default" className="text-[10px]">
                  {claimType === "PTD" ? "100% PTD Sample" : "Death Cert Sample"}
                </Badge>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!selectedRider || loadingSample || !backendOnline}
                  onClick={() => void handleLoadSampleCertificate()}
                  className="border-indigo-300 bg-white text-[#0F1E46] hover:bg-indigo-50"
                >
                  {loadingSample ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <FileCheck2 className="h-3.5 w-3.5 text-[#1E3A8A]" />
                  )}
                  Load Sample Certificate
                </Button>

                <Button
                  type="button"
                  variant="emerald"
                  size="sm"
                  disabled={
                    !selectedRider || loadingSample || submitting || !backendOnline
                  }
                  onClick={() => void handleOneClickSampleAndSubmit()}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  1-Click Sample &amp; Verify
                </Button>
              </div>

              <div className="space-y-1 pt-0.5">
                {otherRiderForMismatch && (
                  <button
                    type="button"
                    disabled={loadingSample || !backendOnline}
                    onClick={() =>
                      void handleLoadSampleCertificate(
                        otherRiderForMismatch.id,
                        claimType
                      )
                    }
                    className="block w-full text-left text-[11px] font-medium text-amber-800 hover:underline disabled:opacity-50"
                  >
                    Test Rider Mismatch: Load {otherRiderForMismatch.name}&rsquo;s{" "}
                    {claimType} cert while {selectedRider?.name} is selected &rarr;
                  </button>
                )}

                {selectedRider && (
                  <button
                    type="button"
                    disabled={loadingSample || !backendOnline}
                    onClick={() =>
                      void handleLoadSampleCertificate(
                        selectedRider.id,
                        oppositeClaimType
                      )
                    }
                    className="block w-full text-left text-[11px] font-medium text-indigo-800 hover:underline disabled:opacity-50"
                  >
                    Test Cross-Type Mismatch: Load {oppositeClaimType} cert while{" "}
                    {claimType} claim is selected &rarr;
                  </button>
                )}
              </div>
            </div>

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                {error}
              </div>
            )}

            <Button
              type="button"
              variant="primary"
              size="lg"
              className="w-full"
              disabled={!selectedRider || submitting || !backendOnline}
              onClick={() => void handleVerifyClaim()}
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Running 4-Step AI &amp; 7-Day Audit...
                </>
              ) : (
                <>
                  <ShieldCheck className="h-4 w-4 text-emerald-300" />
                  {selectedFile
                    ? `Verify ${claimType} Certificate`
                    : `Verify ${claimType} via Active Ledger KYC`}
                </>
              )}
            </Button>
          </CardContent>
        </Card>

        {/* RIGHT COLUMN: 4-STEP PIPELINE & CLAIM HISTORY */}
        <div className="space-y-5 lg:col-span-7">
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <ClipboardCheck className="h-4 w-4 text-[#059669]" />
                    4-Step AI &amp; 7-Day Actuarial Audit Pipeline
                  </CardTitle>
                  <CardDescription>
                    Validates Gemini Vision OCR, Sec-39 beneficiary KYC, 7-day
                    micro-ledger continuity, and instant IMPS/UPI disbursement
                  </CardDescription>
                </div>

                {result && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant={resolvedClaimType === "PTD" ? "default" : "navy"}>
                      {resolvedClaimType}
                    </Badge>
                    <Badge variant={isApproved ? "emerald" : "amber"}>
                      {result.ai_engine}
                    </Badge>
                  </div>
                )}
              </div>
            </CardHeader>

            <CardContent className="space-y-4">
              {!result && !submitting ? (
                <div className="space-y-3 rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-6">
                  <div className="text-center">
                    <ShieldCheck className="mx-auto h-8 w-8 text-slate-400" />
                    <p className="mt-1.5 text-sm font-semibold text-slate-700">
                      Ready for 4-Step {claimType} Claim Adjudication
                    </p>
                    <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
                      Click &ldquo;1-Click Sample &amp; Verify&rdquo; or submit a
                      certificate to trace the live AI OCR, KYC, 7-day ledger, and
                      IMPS/UPI payout pipeline.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {pipelineSteps.map((step) => {
                      const StepIcon = step.icon;
                      return (
                        <div
                          key={step.num}
                          className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600"
                        >
                          <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-100 font-mono text-[11px] font-bold text-slate-500">
                            {step.num}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-slate-700">
                              {step.title}
                            </p>
                          </div>
                          <StepIcon className="ml-auto h-3.5 w-3.5 shrink-0 text-slate-400" />
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {/* LIVE 4-STEP CHECKLIST */}
                  <div className="space-y-2.5">
                    {pipelineSteps.map((step) => {
                      const StepIcon = step.icon;
                      const isRunning = submitting && pipelineStep === step.num;
                      const isDoneInAnim = submitting && pipelineStep > step.num;
                      const isPendingInAnim = submitting && pipelineStep < step.num;

                      const resolvedState = result
                        ? step.passed
                          ? "passed"
                          : "flagged"
                        : isRunning
                          ? "running"
                          : isDoneInAnim
                            ? "passed"
                            : "pending";

                      return (
                        <div
                          key={step.num}
                          className={cn(
                            "rounded-2xl border p-3.5 transition-all duration-300",
                            resolvedState === "passed" &&
                              "border-emerald-200 bg-emerald-50/60",
                            resolvedState === "flagged" &&
                              "border-amber-300 bg-amber-50/70",
                            resolvedState === "running" &&
                              "border-[#1E3A8A] bg-indigo-50/70 shadow-sm ring-2 ring-[#1E3A8A]/15",
                            resolvedState === "pending" &&
                              "border-slate-200 bg-slate-50/60 opacity-65"
                          )}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-start gap-3">
                              <div
                                className={cn(
                                  "flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-xs font-bold",
                                  resolvedState === "passed" &&
                                    "bg-[#059669] text-white",
                                  resolvedState === "flagged" &&
                                    "bg-[#D97706] text-white",
                                  resolvedState === "running" &&
                                    "bg-[#1E3A8A] text-white",
                                  resolvedState === "pending" &&
                                    "bg-slate-200 text-slate-600"
                                )}
                              >
                                {resolvedState === "running" ? (
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                ) : resolvedState === "passed" ? (
                                  <CheckCircle2 className="h-4 w-4" />
                                ) : resolvedState === "flagged" ? (
                                  <AlertTriangle className="h-4 w-4" />
                                ) : (
                                  step.num
                                )}
                              </div>

                              <div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <p className="text-xs font-extrabold text-[#0F1E46] sm:text-sm">
                                    {step.num}. {step.title}
                                  </p>
                                  {step.num === 1 && result && (
                                    <Badge
                                      variant={
                                        step.passed ? "emerald" : "amber"
                                      }
                                      className="text-[10px]"
                                    >
                                      {resolvedClaimType} •{" "}
                                      {selectedFile ? selectedFile.name : "Ledger KYC"}
                                    </Badge>
                                  )}
                                  {step.num === 2 && result && (
                                    <Badge
                                      variant={
                                        step.passed ? "emerald" : "amber"
                                      }
                                      className="text-[10px]"
                                    >
                                      {resolvedBeneficiaryRole}
                                    </Badge>
                                  )}
                                </div>
                                <p className="mt-0.5 text-[11px] text-slate-600">
                                  {isRunning
                                    ? "Executing live verification check..."
                                    : isPendingInAnim
                                      ? "Waiting for prior audit step..."
                                      : step.subtitle}
                                </p>

                                {/* STEP 3 LIVE CONTINUITY METRIC CHIPS */}
                                {step.num === 3 && result && (
                                  <div className="mt-2 flex flex-wrap gap-1.5">
                                    <span
                                      className={cn(
                                        "rounded-lg border px-2 py-0.5 font-mono text-[10px] font-semibold",
                                        (audit?.trailing_7day_rides ??
                                          result.ledger_active_rides ??
                                          0) >= 1
                                          ? "border-emerald-200 bg-white text-emerald-800"
                                          : "border-amber-300 bg-white text-amber-800"
                                      )}
                                    >
                                      trailing_7day_rides:{" "}
                                      {audit?.trailing_7day_rides ??
                                        result.ledger_active_rides ??
                                        0}
                                    </span>
                                    <span
                                      className={cn(
                                        "rounded-lg border px-2 py-0.5 font-mono text-[10px] font-semibold",
                                        (audit ? audit.has_paid_premium : isApproved)
                                          ? "border-emerald-200 bg-white text-emerald-800"
                                          : "border-amber-300 bg-white text-amber-800"
                                      )}
                                    >
                                      total_premium_paid &gt; 0:{" "}
                                      {audit
                                        ? String(Boolean(audit.has_paid_premium))
                                        : String(isApproved)}
                                    </span>
                                    <span
                                      className={cn(
                                        "rounded-lg border px-2 py-0.5 font-mono text-[10px] font-semibold",
                                        (audit ? audit.policy_is_active : isApproved)
                                          ? "border-emerald-200 bg-white text-emerald-800"
                                          : "border-amber-300 bg-white text-amber-800"
                                      )}
                                    >
                                      policy_is_active:{" "}
                                      {audit
                                        ? String(Boolean(audit.policy_is_active))
                                        : String(isApproved)}
                                    </span>
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-1.5">
                              <StepIcon className="hidden h-4 w-4 text-slate-400 sm:block" />
                              <Badge
                                variant={
                                  resolvedState === "passed"
                                    ? "emerald"
                                    : resolvedState === "flagged"
                                      ? "amber"
                                      : resolvedState === "running"
                                        ? "default"
                                        : "muted"
                                }
                                className="text-[10px]"
                              >
                                {resolvedState === "passed"
                                  ? "Passed"
                                  : resolvedState === "flagged"
                                    ? "Flagged"
                                    : resolvedState === "running"
                                      ? "Checking"
                                      : "Queued"}
                              </Badge>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* STEP 4 FINAL PAYOUT VOUCHER OR AMBER REVIEW NOTICE */}
                  {result && isApproved && (
                    <div className="animate-fade-slide-up space-y-4 rounded-2xl border-2 border-emerald-300 bg-gradient-to-br from-emerald-50 via-white to-teal-50 p-5 shadow-sm">
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-200/80 pb-3.5">
                        <div className="flex items-center gap-3">
                          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#059669] text-white shadow-sm">
                            <BadgeCheck className="h-6 w-6" />
                          </div>
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                                Instant Payout Voucher • {result.claim.id}
                              </span>
                              <Badge variant="emerald" className="font-bold">
                                Policy Settled ({resolvedPolicyStatus})
                              </Badge>
                            </div>
                            <h3 className="mt-0.5 text-base font-extrabold text-emerald-950">
                              {result.claim.status}
                            </h3>
                          </div>
                        </div>

                        <div className="text-right">
                          <p className="text-[10px] font-bold uppercase tracking-wide text-emerald-700">
                            Payout Amount
                          </p>
                          <p className="text-2xl font-extrabold text-[#059669]">
                            {formatINR(
                              result.upi_receipt?.payout_amount ??
                                result.claim.payout_amount
                            )}
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-3 rounded-xl border border-emerald-200/80 bg-white p-3.5 text-xs sm:grid-cols-2 lg:grid-cols-4">
                        <div>
                          <span className="text-[10px] font-semibold uppercase text-slate-400">
                            UPI / IMPS Ref
                          </span>
                          <p className="mt-0.5 font-mono text-xs font-extrabold text-[#0F1E46]">
                            {result.upi_receipt?.upi_reference ||
                              result.claim.upi_reference ||
                              "SBIL-IMPS-INSTANT"}
                          </p>
                          {(result.upi_receipt?.upi_vpa || forensic?.upi_vpa) && (
                            <p className="mt-0.5 truncate font-mono text-[10px] font-semibold text-emerald-700">
                              VPA: {result.upi_receipt?.upi_vpa || forensic?.upi_vpa}
                            </p>
                          )}
                        </div>
                        <div>
                          <span className="text-[10px] font-semibold uppercase text-slate-400">
                            Beneficiary
                          </span>
                          <p className="mt-0.5 font-bold text-[#0F1E46]">
                            {resolvedBeneficiaryName}
                          </p>
                          <p className="text-[10px] text-slate-500">
                            {resolvedBeneficiaryRole}
                          </p>
                        </div>
                        <div>
                          <span className="text-[10px] font-semibold uppercase text-slate-400">
                            Settlement Rail
                          </span>
                          <p className="mt-0.5 flex items-center gap-1 font-semibold text-emerald-800">
                            <Landmark className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                            {result.upi_receipt?.settlement_rail ||
                              "NPCI IMPS / UPI Instant Rail"}
                          </p>
                        </div>
                        <div>
                          <span className="text-[10px] font-semibold uppercase text-slate-400">
                            Claim Type &amp; Rides
                          </span>
                          <p className="mt-0.5 font-bold text-slate-800">
                            {resolvedClaimType} • {result.ledger_active_rides} rides
                          </p>
                          <p className="text-[10px] text-slate-500">
                            {formatShortDateTime(
                              result.upi_receipt?.settled_at ||
                                result.claim.created_at
                            )}
                          </p>
                        </div>
                      </div>

                      <p className="rounded-xl border border-emerald-100 bg-white/90 p-3 text-xs text-slate-700">
                        <strong>AI &amp; Continuity Audit Summary:</strong>{" "}
                        {result.claim.ai_verification}
                      </p>
                    </div>
                  )}

                  {result && !isApproved && (
                    <div className="animate-fade-slide-up space-y-3 rounded-2xl border-2 border-amber-300 bg-gradient-to-br from-amber-50 to-orange-50 p-5 shadow-sm">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#D97706] text-white shadow-sm">
                            <ShieldAlert className="h-6 w-6" />
                          </div>
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-amber-800">
                                Claim {result.claim.id} • Fraud / Continuity Hold
                              </span>
                              <Badge variant="amber">
                                Status: {resolvedPolicyStatus}
                              </Badge>
                            </div>
                            <h3 className="mt-0.5 text-base font-extrabold text-amber-950">
                              {result.claim.status}
                            </h3>
                          </div>
                        </div>

                        <div className="text-right">
                          <p className="text-[10px] font-semibold uppercase text-amber-800">
                            Payout Disbursed
                          </p>
                          <p className="text-xl font-extrabold text-slate-700">
                            {formatINR(result.claim.payout_amount)}
                          </p>
                        </div>
                      </div>

                      {audit?.reason && (
                        <div className="rounded-xl border border-amber-200 bg-white/90 p-3 text-xs text-amber-950">
                          <strong>Continuity / Lifecycle Gate Detail:</strong>{" "}
                          {audit.reason}
                        </div>
                      )}

                      <p className="rounded-xl border border-white bg-white/90 p-3 text-xs text-slate-700">
                        <strong>AI Review Summary:</strong>{" "}
                        {result.claim.ai_verification}
                      </p>
                    </div>
                  )}

                  {/* FORENSIC REPORT PANEL (IDENTITY, INTEGRITY, KYC, TAMPER FLAGS & PENNY-DROP) */}
                  {result && forensic && (
                    <div className="animate-fade-slide-up space-y-3 rounded-2xl border border-indigo-200 bg-white p-4 shadow-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                        <div className="flex items-center gap-2">
                          <Fingerprint className="h-4 w-4 text-[#1E3A8A]" />
                          <h4 className="text-xs font-extrabold uppercase tracking-wide text-[#0F1E46]">
                            Dual-Doc Forensic &amp; NPCI VPA Penny-Drop Report
                          </h4>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge
                            variant={
                              forensic.kyc_cross_checked ? "emerald" : "outline"
                            }
                            className="text-[10px]"
                          >
                            {forensic.kyc_cross_checked
                              ? "Sec-39 KYC Cross-Checked"
                              : "Primary Doc / Ledger Only"}
                          </Badge>
                          <Badge
                            variant={
                              forensic.penny_drop_verified ? "emerald" : "danger"
                            }
                            className="text-[10px]"
                          >
                            {forensic.penny_drop_verified
                              ? `Penny-Drop Verified${
                                  forensic.penny_drop_account_name
                                    ? `: ${forensic.penny_drop_account_name}`
                                    : ""
                                }`
                              : `Penny-Drop Flagged${
                                  forensic.penny_drop_account_name
                                    ? `: ${forensic.penny_drop_account_name}`
                                    : ""
                                }`}
                          </Badge>
                          {(result.upi_receipt?.upi_vpa || forensic.upi_vpa) && (
                            <Badge variant="default" className="font-mono text-[10px]">
                              {result.upi_receipt?.upi_vpa || forensic.upi_vpa}
                            </Badge>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-slate-600">
                              Identity Match Score
                            </span>
                            <span
                              className={cn(
                                "font-mono font-extrabold",
                                forensic.identity_match_score >= 75
                                  ? "text-[#059669]"
                                  : "text-[#D97706]"
                              )}
                            >
                              {forensic.identity_match_score}%
                            </span>
                          </div>
                          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                            <div
                              className={cn(
                                "h-full rounded-full transition-all duration-500",
                                forensic.identity_match_score >= 75
                                  ? "bg-[#059669]"
                                  : "bg-[#D97706]"
                              )}
                              style={{
                                width: `${Math.max(
                                  4,
                                  Math.min(100, Number(forensic.identity_match_score || 0))
                                )}%`,
                              }}
                            />
                          </div>
                        </div>

                        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-slate-600">
                              Document Integrity Score
                            </span>
                            <span
                              className={cn(
                                "font-mono font-extrabold",
                                forensic.document_integrity_score >= 75
                                  ? "text-[#059669]"
                                  : "text-[#D97706]"
                              )}
                            >
                              {forensic.document_integrity_score}%
                            </span>
                          </div>
                          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                            <div
                              className={cn(
                                "h-full rounded-full transition-all duration-500",
                                forensic.document_integrity_score >= 75
                                  ? "bg-[#1E3A8A]"
                                  : "bg-[#EF4444]"
                              )}
                              style={{
                                width: `${Math.max(
                                  4,
                                  Math.min(
                                    100,
                                    Number(forensic.document_integrity_score || 0)
                                  )
                                )}%`,
                              }}
                            />
                          </div>
                        </div>
                      </div>

                      {Array.isArray(forensic.tamper_flags) &&
                      forensic.tamper_flags.length > 0 ? (
                        <div className="space-y-1.5 rounded-xl border border-red-200 bg-red-50/80 p-3 text-xs text-red-900">
                          <p className="font-bold">
                            Forensic Tamper / Mismatch Flags ({forensic.tamper_flags.length})
                          </p>
                          <ul className="list-disc space-y-0.5 pl-4 text-[11px]">
                            {forensic.tamper_flags.map((flag, idx) => (
                              <li key={`${idx}-${flag}`}>{flag}</li>
                            ))}
                          </ul>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/60 px-3 py-2 text-[11px] text-emerald-900">
                          <span className="flex items-center gap-1.5 font-semibold">
                            <CheckCircle2 className="h-3.5 w-3.5 text-[#059669]" />
                            0 Tamper Flags Detected —{" "}
                            {forensic.forensic_summary ||
                              "Beneficiary identity & document metadata consistent."}
                          </span>
                          {forensic.kyc_engine && (
                            <span className="font-mono text-[10px] text-emerald-700">
                              {forensic.kyc_engine}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          {/* RECENT CLAIM AUDIT HISTORY */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Recent Claim Audit History</CardTitle>
              <CardDescription>
                Claim records logged for {selectedRider?.name || "selected rider"}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {riderClaims.length === 0 ? (
                <p className="py-3 text-xs text-slate-500">
                  No claims recorded yet for this policyholder.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {riderClaims.map((claim) => {
                    const approved = claim.status.toUpperCase().includes("APPROVED");
                    const histType = String(claim.claim_type || "DEATH").toUpperCase();
                    const histBeneficiary =
                      claim.beneficiary_name ||
                      (histType === "PTD" ? claim.rider_name : claim.nominee_name);
                    return (
                      <div
                        key={claim.id}
                        className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {approved ? (
                              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                            ) : (
                              <AlertTriangle className="h-4 w-4 text-amber-600" />
                            )}
                            <span className="font-bold text-[#0F1E46]">
                              {claim.status}
                            </span>
                            <Badge
                              variant={histType === "PTD" ? "default" : "navy"}
                              className="text-[10px]"
                            >
                              {histType}
                            </Badge>
                            <Badge variant="outline" className="text-[10px]">
                              Beneficiary: {histBeneficiary}
                            </Badge>
                            {claim.upi_reference && (
                              <Badge
                                variant="emerald"
                                className="font-mono text-[10px]"
                              >
                                {claim.upi_reference}
                              </Badge>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-600">
                            {claim.ai_verification}
                          </p>
                          <p className="text-[10px] text-slate-400">
                            {claim.id} • {formatShortDateTime(claim.created_at)}
                            {claim.incident_date
                              ? ` • Incident: ${claim.incident_date}`
                              : ""}
                          </p>
                        </div>

                        <Badge
                          variant={approved ? "emerald" : "amber"}
                          className="shrink-0"
                        >
                          {approved
                            ? `Payout ${formatINR(claim.payout_amount)}`
                            : "Manual Review"}
                        </Badge>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
