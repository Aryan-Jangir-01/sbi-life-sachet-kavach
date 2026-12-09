import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  FileImage,
  HeartHandshake,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UploadCloud,
} from "lucide-react";
import { fetchSampleCertificateBlob, verifyClaim } from "@/lib/api";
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

export function ClaimSetu({
  riders,
  claims,
  selectedRider,
  backendOnline,
  onSelectRider,
  onDataChanged,
}) {
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [dragActive, setDragActive] = useState(false);

  const [loadingSample, setLoadingSample] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);

  const fileInputRef = useRef(null);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const setFileWithPreview = useCallback((file) => {
    const nextUrl = file ? URL.createObjectURL(file) : null;
    setSelectedFile(file);
    setError(null);
    setPreviewUrl(nextUrl);
  }, []);

  useEffect(() => {
    setResult(null);
    setError(null);
  }, [selectedRider?.id]);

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

  const handleLoadSampleCertificate = async (forRiderId) => {
    const targetId = forRiderId || selectedRider?.id;
    if (!targetId) return;
    setLoadingSample(true);
    setError(null);
    try {
      const blob = await fetchSampleCertificateBlob(targetId);
      const sampleFile = new File([blob], `sample_mortality_${targetId}.png`, {
        type: "image/png",
      });
      setFileWithPreview(sampleFile);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not load sample mortality certificate."
      );
    } finally {
      setLoadingSample(false);
    }
  };

  const handleVerifyClaim = async (overrideFile) => {
    if (!selectedRider) return;
    const fileToSend = overrideFile !== undefined ? overrideFile : selectedFile;

    setSubmitting(true);
    setError(null);
    try {
      const res = await verifyClaim({
        riderId: selectedRider.id,
        document: fileToSend,
      });
      setResult(res);
      onDataChanged();
    } catch (err) {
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
      const blob = await fetchSampleCertificateBlob(selectedRider.id);
      const sampleFile = new File(
        [blob],
        `sample_mortality_${selectedRider.id}.png`,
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

  const otherRiderForMismatch = riders.find((r) => r.id !== selectedRider?.id);
  const riderClaims = claims.filter((c) => c.rider_id === selectedRider?.id);
  const isApproved = result?.claim?.status?.toUpperCase().includes("APPROVED");

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-indigo-200/80 bg-gradient-to-r from-[#0F1E46] via-[#1E3A8A] to-[#0F1E46] p-5 text-white shadow-md">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-400/20 text-emerald-300 ring-1 ring-emerald-300/40">
              <HeartHandshake className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-extrabold tracking-tight">
                  Nominee Claim Setu — Zero-Hassle Instant Payout
                </h2>
                <Badge className="border-emerald-300/40 bg-emerald-500/20 text-emerald-200">
                  Gemini Vision + Ledger Audit
                </Badge>
              </div>
              <p className="mt-1 text-xs text-indigo-100 sm:text-sm">
                Upload a Death Certificate / Hospital Mortality Summary (or run ledger
                KYC verification) to approve SBI Life Term Cover payout instantly.
              </p>
            </div>
          </div>

          <div className="shrink-0 rounded-xl border border-white/15 bg-white/10 px-4 py-2.5 text-xs backdrop-blur-sm">
            <p className="text-indigo-200">Registered Nominee</p>
            <p className="mt-0.5 font-bold text-white">
              {selectedRider
                ? `${selectedRider.nominee_name} (${selectedRider.nominee_relation})`
                : "Select a rider below"}
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <UploadCloud className="h-4 w-4 text-[#1E3A8A]" />
              Submit Term Life Claim
            </CardTitle>
            <CardDescription>
              Select policyholder and upload mortality certificate (optional for ledger
              demo)
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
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
                disabled={riders.length === 0}
                className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 focus:border-[#1E3A8A] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/15"
              >
                {riders.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} • {r.id} (Nominee: {r.nominee_name})
                  </option>
                ))}
              </select>
            </div>

            {selectedRider && (
              <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                <div>
                  <span className="text-[10px] font-semibold uppercase text-slate-400">
                    Nominee
                  </span>
                  <p className="font-bold text-[#0F1E46]">
                    {selectedRider.nominee_name} ({selectedRider.nominee_relation})
                  </p>
                </div>
                <div>
                  <span className="text-[10px] font-semibold uppercase text-slate-400">
                    Active Term Life Cover
                  </span>
                  <p className="font-bold text-[#059669]">
                    {formatINR(selectedRider.active_cover)}
                  </p>
                </div>
              </div>
            )}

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
                    alt="Uploaded Death Certificate Preview"
                    className="mx-auto max-h-56 rounded-xl border border-slate-200 object-contain shadow-sm"
                  />
                  <div className="flex items-center justify-center gap-2 text-xs font-semibold text-[#0F1E46]">
                    <FileImage className="h-4 w-4 text-emerald-600" />
                    <span className="max-w-[240px] truncate">{selectedFile?.name}</span>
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
                    Drop Death Certificate / Mortality Record here
                  </p>
                  <p className="text-xs text-slate-500">
                    Supports PNG, JPG, WEBP up to 5 MB
                  </p>
                </div>
              )}
            </div>

            <div className="space-y-2 rounded-xl border border-indigo-200/80 bg-indigo-50/50 p-3">
              <p className="text-[11px] font-bold uppercase tracking-wide text-[#1E3A8A]">
                Judge Demo Shortcuts
              </p>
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

              {otherRiderForMismatch && (
                <button
                  type="button"
                  disabled={loadingSample || !backendOnline}
                  onClick={() =>
                    void handleLoadSampleCertificate(otherRiderForMismatch.id)
                  }
                  className="w-full text-left text-[11px] font-medium text-amber-800 hover:underline disabled:opacity-50"
                >
                  Test Fraud Mismatch: Load {otherRiderForMismatch.name}&rsquo;s
                  certificate while {selectedRider?.name} is selected &rarr;
                </button>
              )}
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
                  Running Gemini AI &amp; Ledger Audit...
                </>
              ) : (
                <>
                  <ShieldCheck className="h-4 w-4 text-emerald-300" />
                  {selectedFile
                    ? "Verify Uploaded Certificate"
                    : "Verify via Active Ledger KYC"}
                </>
              )}
            </Button>
          </CardContent>
        </Card>

        <div className="space-y-5 lg:col-span-7">
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <ClipboardCheck className="h-4 w-4 text-[#059669]" />
                    AI Verification &amp; Instant Payout Adjudication
                  </CardTitle>
                  <CardDescription>
                    Validates document authenticity against pay-as-you-earn micro
                    deductions
                  </CardDescription>
                </div>

                {result && (
                  <Badge variant={isApproved ? "emerald" : "amber"}>
                    {result.ai_engine}
                  </Badge>
                )}
              </div>
            </CardHeader>

            <CardContent className="space-y-4">
              {!result && !submitting ? (
                <div className="space-y-2 rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-8 text-center">
                  <ShieldCheck className="mx-auto h-9 w-9 text-slate-400" />
                  <p className="text-sm font-semibold text-slate-700">
                    Ready for instant claim verification
                  </p>
                  <p className="mx-auto max-w-md text-xs text-slate-500">
                    Click &ldquo;1-Click Sample &amp; Verify&rdquo; or submit an image
                    to run Gemini AI verification &amp; approve the Term Life payout.
                  </p>
                </div>
              ) : submitting ? (
                <div className="flex flex-col items-center justify-center space-y-3 rounded-2xl border border-indigo-200 bg-indigo-50/40 p-10 text-center">
                  <Loader2 className="h-8 w-8 animate-spin text-[#1E3A8A]" />
                  <p className="text-sm font-bold text-[#0F1E46]">
                    Verifying Document &amp; Micro-Policy Ledger...
                  </p>
                </div>
              ) : result ? (
                <div
                  className={cn(
                    "animate-fade-slide-up rounded-2xl border p-5 shadow-sm space-y-4",
                    isApproved
                      ? "border-emerald-300 bg-gradient-to-br from-emerald-50 to-teal-50"
                      : "border-amber-300 bg-gradient-to-br from-amber-50 to-orange-50"
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div
                        className={cn(
                          "flex h-11 w-11 items-center justify-center rounded-2xl text-white shadow-sm",
                          isApproved ? "bg-[#059669]" : "bg-[#D97706]"
                        )}
                      >
                        {isApproved ? (
                          <CheckCircle2 className="h-6 w-6" />
                        ) : (
                          <ShieldAlert className="h-6 w-6" />
                        )}
                      </div>
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          Claim {result.claim.id}
                        </p>
                        <h3
                          className={cn(
                            "text-base font-extrabold",
                            isApproved ? "text-emerald-900" : "text-amber-900"
                          )}
                        >
                          {result.claim.status}
                        </h3>
                      </div>
                    </div>

                    <div className="text-right">
                      <p className="text-[10px] font-semibold uppercase text-slate-500">
                        Approved Payout
                      </p>
                      <p
                        className={cn(
                          "text-xl font-extrabold",
                          isApproved ? "text-[#059669]" : "text-slate-700"
                        )}
                      >
                        {formatINR(result.claim.payout_amount)}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5 rounded-xl bg-white/80 p-3 text-xs">
                    <div>
                      <span className="text-[10px] font-semibold uppercase text-slate-400">
                        Policyholder
                      </span>
                      <p className="font-bold text-[#0F1E46]">
                        {result.claim.rider_name}
                      </p>
                    </div>
                    <div>
                      <span className="text-[10px] font-semibold uppercase text-slate-400">
                        Nominee
                      </span>
                      <p className="font-bold text-[#0F1E46]">
                        {result.claim.nominee_name}
                      </p>
                    </div>
                    <div>
                      <span className="text-[10px] font-semibold uppercase text-slate-400">
                        Active Rides Audited
                      </span>
                      <p className="font-mono font-bold text-[#059669]">
                        {result.ledger_active_rides}
                      </p>
                    </div>
                  </div>

                  <p className="rounded-xl border border-white bg-white/90 p-3 text-xs text-slate-700">
                    <strong>AI Verification Summary:</strong>{" "}
                    {result.claim.ai_verification}
                  </p>
                </div>
              ) : null}
            </CardContent>
          </Card>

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
                    return (
                      <div
                        key={claim.id}
                        className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            {approved ? (
                              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                            ) : (
                              <AlertTriangle className="h-4 w-4 text-amber-600" />
                            )}
                            <span className="font-bold text-[#0F1E46]">
                              {claim.status}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-600">
                            {claim.ai_verification}
                          </p>
                          <p className="text-[10px] text-slate-400">
                            {claim.id} • {formatShortDateTime(claim.created_at)}
                          </p>
                        </div>

                        <Badge variant={approved ? "emerald" : "amber"}>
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
