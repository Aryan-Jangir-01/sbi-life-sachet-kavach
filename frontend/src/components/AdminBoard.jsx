import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  CloudRain,
  IndianRupee,
  Loader2,
  RefreshCw,
  Scale,
  ShieldCheck,
  Sliders,
  TrendingUp,
  Users,
  Zap,
} from "lucide-react";
import { getActuarialMetrics, runActuarialStressTest } from "@/lib/api";
import { COVER_TIERS } from "@/lib/constants";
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

const STRESS_PRESETS = [
  {
    id: "baseline",
    label: "Baseline 25K Riders",
    active_riders: 25000,
    avg_daily_rides: 12,
    high_risk_share_pct: 25,
    claim_incidence_bps: 8,
  },
  {
    id: "monsoon",
    label: "Monsoon Surge 50K",
    active_riders: 50000,
    avg_daily_rides: 14,
    high_risk_share_pct: 65,
    claim_incidence_bps: 24,
  },
  {
    id: "mega",
    label: "Mega Scale 1L Riders",
    active_riders: 100000,
    avg_daily_rides: 15,
    high_risk_share_pct: 40,
    claim_incidence_bps: 10,
  },
];

function getSustainabilityBadgeVariant(status) {
  const normalized = String(status || "MONITOR").toUpperCase();
  if (normalized === "SURPLUS") return "emerald";
  if (normalized === "BALANCED") return "amber";
  return "danger";
}

function formatCompactINR(amount) {
  const num = Number(amount || 0);
  if (!Number.isFinite(num)) return "₹0";
  if (Math.abs(num) >= 1e7) {
    return `₹${(num / 1e7).toFixed(2)} Cr`;
  }
  if (Math.abs(num) >= 1e5) {
    return `₹${(num / 1e5).toFixed(2)} L`;
  }
  return formatINR(num);
}

export function AdminBoard({
  riders,
  transactions,
  claims,
  summary,
  backendOnline,
  refreshing,
  onRefresh,
}) {
  const [txFilter, setTxFilter] = useState("all");
  const [hoveredTier, setHoveredTier] = useState(null);

  const [actuarialMetrics, setActuarialMetrics] = useState(null);
  const [loadingMetrics, setLoadingMetrics] = useState(false);

  const [activePresetId, setActivePresetId] = useState("baseline");
  const [simParams, setSimParams] = useState({
    active_riders: STRESS_PRESETS[0].active_riders,
    avg_daily_rides: STRESS_PRESETS[0].avg_daily_rides,
    high_risk_share_pct: STRESS_PRESETS[0].high_risk_share_pct,
    claim_incidence_bps: STRESS_PRESETS[0].claim_incidence_bps,
  });
  const [stressResult, setStressResult] = useState(null);
  const [runningStress, setRunningStress] = useState(false);
  const [stressError, setStressError] = useState(null);
  const stressReqSeqRef = useRef(0);

  const loadActuarialMetrics = useCallback(async () => {
    if (!backendOnline) return;
    setLoadingMetrics(true);
    try {
      const data = await getActuarialMetrics();
      const resolvedMetrics = data?.live_metrics ?? data ?? null;
      setActuarialMetrics(resolvedMetrics);
    } catch {
      // Keep previous metrics snapshot if request fails transiently
    } finally {
      setLoadingMetrics(false);
    }
  }, [backendOnline]);

  useEffect(() => {
    void loadActuarialMetrics();
  }, [
    loadActuarialMetrics,
    riders.length,
    transactions.length,
    claims.length,
    summary?.total_premium_pool,
  ]);

  const executeStressTest = useCallback(
    async (params) => {
      if (!backendOnline) return;
      const reqId = ++stressReqSeqRef.current;
      setRunningStress(true);
      setStressError(null);
      try {
        const res = await runActuarialStressTest({
          active_riders: params.active_riders,
          avg_daily_rides: params.avg_daily_rides,
          high_risk_share: Number((params.high_risk_share_pct / 100).toFixed(2)),
          claim_incidence_bps: params.claim_incidence_bps,
        });
        if (reqId === stressReqSeqRef.current) {
          setStressResult(res);
        }
      } catch (err) {
        if (reqId === stressReqSeqRef.current) {
          setStressError(
            err instanceof Error
              ? err.message
              : "Failed to run actuarial stress simulation."
          );
        }
      } finally {
        if (reqId === stressReqSeqRef.current) {
          setRunningStress(false);
        }
      }
    },
    [backendOnline]
  );

  useEffect(() => {
    if (!backendOnline) return;
    const timerId = window.setTimeout(() => {
      void executeStressTest(simParams);
    }, 110);
    return () => window.clearTimeout(timerId);
  }, [simParams, backendOnline, executeStressTest]);

  const handleSliderChange = (field, rawValue) => {
    const val = Number(rawValue);
    setActivePresetId("custom");
    setSimParams((prev) => ({
      ...prev,
      [field]: val,
    }));
  };

  const handleSelectPreset = (preset) => {
    setActivePresetId(preset.id);
    setSimParams({
      active_riders: preset.active_riders,
      avg_daily_rides: preset.avg_daily_rides,
      high_risk_share_pct: preset.high_risk_share_pct,
      claim_incidence_bps: preset.claim_incidence_bps,
    });
  };

  const handleRefreshAll = () => {
    onRefresh?.();
    void loadActuarialMetrics();
  };

  const riderLookup = useMemo(() => {
    const map = new Map();
    riders.forEach((r) => map.set(r.id, r));
    return map;
  }, [riders]);

  const { normalCount, highCount } = useMemo(() => {
    let normal = 0;
    let high = 0;
    transactions.forEach((tx) => {
      if (String(tx.risk_level || "").toUpperCase().includes("HIGH")) {
        high += 1;
      } else {
        normal += 1;
      }
    });
    return { normalCount: normal, highCount: high };
  }, [transactions]);

  const totalShifts = normalCount + highCount;
  const normalPct =
    totalShifts > 0 ? Math.round((normalCount / totalShifts) * 100) : 50;
  const highPct = totalShifts > 0 ? 100 - normalPct : 50;
  const displayNormalWidth =
    highCount === 0 ? 100 : normalCount === 0 ? 0 : Math.min(90, Math.max(10, normalPct));
  const displayHighWidth =
    normalCount === 0 ? 100 : highCount === 0 ? 0 : 100 - displayNormalWidth;

  const filteredTransactions = useMemo(() => {
    if (txFilter === "high") {
      return transactions.filter((tx) =>
        String(tx.risk_level || "").toUpperCase().includes("HIGH")
      );
    }
    if (txFilter === "normal") {
      return transactions.filter(
        (tx) => !String(tx.risk_level || "").toUpperCase().includes("HIGH")
      );
    }
    return transactions;
  }, [transactions, txFilter]);

  const totalPremiumPool =
    summary?.total_premium_pool ??
    riders.reduce((acc, r) => acc + Number(r.total_premium_paid || 0), 0);
  const settledPoliciesCount =
    summary?.settled_policies ??
    riders.filter((r) => String(r.policy_status || "").toUpperCase() === "CLAIM_SETTLED")
      .length;
  const activePoliciesCount =
    summary?.active_policies ??
    riders.filter((r) => String(r.policy_status || "ACTIVE").toUpperCase() === "ACTIVE")
      .length;
  const totalActiveCover =
    summary?.total_active_cover ??
    riders
      .filter((r) => String(r.policy_status || "ACTIVE").toUpperCase() === "ACTIVE")
      .reduce((acc, r) => acc + Number(r.active_cover || 0), 0);
  const highRiskDisplayCount = summary?.high_risk_shifts ?? highCount;
  const approvedClaims =
    summary?.approved_claims ??
    claims.filter((c) => String(c.status || "").toUpperCase().includes("APPROVED")).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-extrabold text-[#0F1E46]">
            SBI Life Sachet Kavach — Insurer Command &amp; Ledger
          </h2>
          <p className="text-xs text-slate-500">
            Live Term Life &amp; Permanent Total Disability micro-premium pool and
            Pay-As-You-Earn ledger
          </p>
        </div>

        <Button
          type="button"
          variant="primary"
          size="sm"
          onClick={handleRefreshAll}
          disabled={refreshing || !backendOnline}
        >
          <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} />
          Refresh Dashboard
        </Button>
      </div>

      {/* KPI CARDS */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="border-indigo-200/70">
          <CardContent className="p-5">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Active Gig Policies
                </p>
                <p className="mt-1 text-3xl font-extrabold text-[#0F1E46]">
                  {activePoliciesCount}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Total Term Cover{" "}
                  <strong className="text-[#059669]">
                    {formatINR(totalActiveCover)}
                  </strong>
                  {settledPoliciesCount > 0 && (
                    <span className="ml-1 text-amber-700">
                      • {activePoliciesCount} active, {settledPoliciesCount} settled
                    </span>
                  )}
                </p>
              </div>
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-[#1E3A8A]">
                <Users className="h-5 w-5" />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border-emerald-200/80">
          <CardContent className="p-5">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Micro-Premium Pool
                </p>
                <p className="mt-1 text-3xl font-extrabold text-[#059669]">
                  {formatINR(totalPremiumPool)}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Collected via ₹2 / ₹4 per-ride deductions
                </p>
              </div>
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-[#059669]">
                <IndianRupee className="h-5 w-5" />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border-amber-200/80">
          <CardContent className="p-5">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  High-Risk 2X Boosts
                </p>
                <p className="mt-1 text-3xl font-extrabold text-[#D97706]">
                  {highRiskDisplayCount}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Rain/Night shifts at {formatINR(COVER_TIERS.highRiskCover)} Term Cover
                </p>
              </div>
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-[#D97706]">
                <AlertTriangle className="h-5 w-5" />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border-slate-200">
          <CardContent className="p-5">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Claim Setu Status
                </p>
                <p className="mt-1 text-3xl font-extrabold text-[#0F1E46]">
                  {approvedClaims} / {claims.length}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Approved for instant Death / 100% PTD payout
                </p>
              </div>
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-[#0F1E46]">
                <Activity className="h-5 w-5" />
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* ACTUARIAL SOLVENCY & MONSOON STRESS-TEST SIMULATOR */}
      <Card className="overflow-hidden border-indigo-200/80 shadow-sm">
        <CardHeader className="border-b border-slate-100 bg-gradient-to-r from-[#0F1E46] via-[#172B63] to-[#0F1E46] text-white">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="flex items-center gap-2 text-white">
                  <Scale className="h-4 w-4 text-emerald-300" />
                  Actuarial Solvency &amp; Monsoon Stress-Test Simulator
                </CardTitle>
                {stressResult?.sustainability_status && (
                  <Badge
                    variant={getSustainabilityBadgeVariant(
                      stressResult.sustainability_status
                    )}
                    className="font-mono text-[10px] font-extrabold uppercase tracking-wider"
                  >
                    {stressResult.sustainability_status}
                  </Badge>
                )}
              </div>
              <CardDescription className="mt-1 text-indigo-200">
                Real-time Term Life (Death + 100% PTD) reserve adequacy, 70%
                stop-loss reinsurance treaty, and monsoon shift shock modeling
              </CardDescription>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {STRESS_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleSelectPreset(preset)}
                  className={cn(
                    "rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-all",
                    activePresetId === preset.id
                      ? "border-emerald-300 bg-emerald-500 text-white shadow-sm"
                      : "border-white/25 bg-white/10 text-indigo-100 hover:bg-white/20"
                  )}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-5 p-5">
          {/* LIVE SANDBOX PORTFOLIO TELEMETRY STRIP (getActuarialMetrics) */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-3.5">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#0F1E46]">
                <TrendingUp className="h-3.5 w-3.5 text-[#059669]" />
                Live Ledger Actuarial Snapshot
              </span>
              <div className="flex items-center gap-2">
                {loadingMetrics && (
                  <span className="inline-flex items-center gap-1 text-[10px] text-slate-500">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    Syncing...
                  </span>
                )}
                {actuarialMetrics?.sustainability_status && (
                  <Badge
                    variant={getSustainabilityBadgeVariant(
                      actuarialMetrics.sustainability_status
                    )}
                    className="text-[10px]"
                  >
                    Portfolio: {actuarialMetrics.sustainability_status} (
                    {Number(actuarialMetrics.combined_solvency_ratio || 0).toFixed(2)}x)
                  </Badge>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
              <div className="rounded-xl border border-slate-200/80 bg-white px-3 py-2">
                <p className="text-[10px] font-semibold uppercase text-slate-400">
                  Daily Pool (Live)
                </p>
                <p className="mt-0.5 font-mono text-sm font-extrabold text-[#059669]">
                  {formatINR(actuarialMetrics?.daily_micro_premium_pool ?? totalPremiumPool)}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200/80 bg-white px-3 py-2">
                <p className="text-[10px] font-semibold uppercase text-slate-400">
                  Annual Run-Rate
                </p>
                <p className="mt-0.5 font-mono text-sm font-extrabold text-[#0F1E46]">
                  {formatCompactINR(actuarialMetrics?.annualized_run_rate ?? 0)}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200/80 bg-white px-3 py-2">
                <p className="text-[10px] font-semibold uppercase text-slate-400">
                  Active Exposure
                </p>
                <p className="mt-0.5 font-mono text-sm font-extrabold text-[#1E3A8A]">
                  {formatCompactINR(
                    actuarialMetrics?.active_cover_exposure ?? totalActiveCover
                  )}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200/80 bg-white px-3 py-2">
                <p className="text-[10px] font-semibold uppercase text-slate-400">
                  30D Mortality+PTD Res
                </p>
                <p className="mt-0.5 font-mono text-sm font-extrabold text-amber-700">
                  {formatINR(
                    actuarialMetrics?.expected_monthly_mortality_ptd_reserve ?? 0
                  )}
                </p>
              </div>
              <div className="col-span-2 rounded-xl border border-slate-200/80 bg-white px-3 py-2 sm:col-span-1">
                <p className="text-[10px] font-semibold uppercase text-slate-400">
                  Stop-Loss Cover
                </p>
                <p className="mt-0.5 font-mono text-sm font-extrabold text-slate-800">
                  {formatCompactINR(
                    actuarialMetrics?.reinsurance_stop_loss_cover ?? 0
                  )}
                </p>
              </div>
            </div>
          </div>

          {/* INTERACTIVE SLIDERS + LIVE PROJECTION OUTPUTS */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* LEFT: 4 INTERACTIVE STRESS SLIDERS */}
            <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 lg:col-span-5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0F1E46]">
                  <Sliders className="h-3.5 w-3.5 text-[#1E3A8A]" />
                  Scale &amp; Monsoon Stress Parameters
                </span>
                {runningStress && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#1E3A8A]" />
                )}
              </div>

              <div className="space-y-3.5">
                <div>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <label
                      htmlFor="slider-active-riders"
                      className="font-semibold text-slate-700"
                    >
                      Active Riders
                    </label>
                    <span className="rounded bg-indigo-50 px-2 py-0.5 font-mono text-[11px] font-bold text-[#1E3A8A]">
                      {simParams.active_riders.toLocaleString("en-IN")}
                    </span>
                  </div>
                  <input
                    id="slider-active-riders"
                    type="range"
                    min={1000}
                    max={100000}
                    step={1000}
                    value={simParams.active_riders}
                    onChange={(e) =>
                      handleSliderChange("active_riders", e.target.value)
                    }
                    className="h-2 w-full cursor-pointer accent-[#0F1E46]"
                  />
                  <div className="mt-0.5 flex justify-between text-[10px] text-slate-400">
                    <span>1,000</span>
                    <span>50,000</span>
                    <span>1,00,000</span>
                  </div>
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <label
                      htmlFor="slider-daily-rides"
                      className="font-semibold text-slate-700"
                    >
                      Daily Rides / Rider
                    </label>
                    <span className="rounded bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-bold text-[#059669]">
                      {simParams.avg_daily_rides} rides/day
                    </span>
                  </div>
                  <input
                    id="slider-daily-rides"
                    type="range"
                    min={5}
                    max={25}
                    step={1}
                    value={simParams.avg_daily_rides}
                    onChange={(e) =>
                      handleSliderChange("avg_daily_rides", e.target.value)
                    }
                    className="h-2 w-full cursor-pointer accent-[#059669]"
                  />
                  <div className="mt-0.5 flex justify-between text-[10px] text-slate-400">
                    <span>5 rides</span>
                    <span>15 rides</span>
                    <span>25 rides</span>
                  </div>
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <label
                      htmlFor="slider-high-risk-share"
                      className="inline-flex items-center gap-1 font-semibold text-slate-700"
                    >
                      <CloudRain className="h-3.5 w-3.5 text-amber-600" />
                      High-Risk Shift Share (₹4 → ₹6L)
                    </label>
                    <span className="rounded bg-amber-50 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-800">
                      {simParams.high_risk_share_pct}%
                    </span>
                  </div>
                  <input
                    id="slider-high-risk-share"
                    type="range"
                    min={10}
                    max={80}
                    step={5}
                    value={simParams.high_risk_share_pct}
                    onChange={(e) =>
                      handleSliderChange("high_risk_share_pct", e.target.value)
                    }
                    className="h-2 w-full cursor-pointer accent-[#D97706]"
                  />
                  <div className="mt-0.5 flex justify-between text-[10px] text-slate-400">
                    <span>10% Calm</span>
                    <span>45% Mixed</span>
                    <span>80% Monsoon</span>
                  </div>
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <label
                      htmlFor="slider-incidence-bps"
                      className="font-semibold text-slate-700"
                    >
                      Monthly Mortality + PTD Incidence
                    </label>
                    <span className="rounded bg-rose-50 px-2 py-0.5 font-mono text-[11px] font-bold text-rose-700">
                      {simParams.claim_incidence_bps} bps
                    </span>
                  </div>
                  <input
                    id="slider-incidence-bps"
                    type="range"
                    min={2}
                    max={40}
                    step={1}
                    value={simParams.claim_incidence_bps}
                    onChange={(e) =>
                      handleSliderChange("claim_incidence_bps", e.target.value)
                    }
                    className="h-2 w-full cursor-pointer accent-[#EF4444]"
                  />
                  <div className="mt-0.5 flex justify-between text-[10px] text-slate-400">
                    <span>2 bps (Low)</span>
                    <span>20 bps (Stress)</span>
                    <span>40 bps (Extreme)</span>
                  </div>
                </div>
              </div>
            </div>

            {/* RIGHT: SOLVENCY OUTPUTS & RESERVE VS LIABILITY BAR */}
            <div className="space-y-4 lg:col-span-7">
              {stressError && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                  {stressError}
                </div>
              )}

              {(() => {
                const dailyPool = Number(stressResult?.daily_premium_pool || 0);
                const monthlyPool = Number(stressResult?.monthly_premium_pool || 0);
                const claimOutflow = Number(
                  stressResult?.expected_monthly_claim_outflow || 0
                );
                const reinsuranceBuf = Number(
                  stressResult?.reinsurance_buffer || 0
                );
                const solvencyRatio = Number(stressResult?.solvency_ratio || 0);
                const status = String(
                  stressResult?.sustainability_status || "BALANCED"
                ).toUpperCase();
                const opsCost = monthlyPool * 0.1;
                const netRetainedLiability =
                  Math.max(0, claimOutflow - reinsuranceBuf) + opsCost;
                const reserveCapacity = monthlyPool + reinsuranceBuf;
                const maxBarScale = Math.max(
                  reserveCapacity,
                  claimOutflow + opsCost,
                  1
                );

                const poolPct = Math.min(
                  100,
                  Math.round((monthlyPool / maxBarScale) * 100)
                );
                const treatyPct = Math.min(
                  100 - poolPct,
                  Math.round((reinsuranceBuf / maxBarScale) * 100)
                );
                const claimsPct = Math.min(
                  100,
                  Math.round((claimOutflow / maxBarScale) * 100)
                );
                const opsPct = Math.min(
                  100 - claimsPct,
                  Math.round((opsCost / maxBarScale) * 100)
                );

                return (
                  <>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                      <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5">
                        <p className="text-[10px] font-bold uppercase tracking-wide text-emerald-800">
                          Daily Premium Pool
                        </p>
                        <p className="mt-1 font-mono text-lg font-extrabold text-[#059669]">
                          {formatCompactINR(dailyPool)}
                        </p>
                        <p className="text-[10px] text-emerald-700">
                          {formatINR(dailyPool)}/day
                        </p>
                      </div>

                      <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-3.5">
                        <p className="text-[10px] font-bold uppercase tracking-wide text-[#1E3A8A]">
                          Monthly Premium Pool
                        </p>
                        <p className="mt-1 font-mono text-lg font-extrabold text-[#0F1E46]">
                          {formatCompactINR(monthlyPool)}
                        </p>
                        <p className="text-[10px] text-indigo-700">
                          30-day pooled inflow
                        </p>
                      </div>

                      <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5">
                        <p className="text-[10px] font-bold uppercase tracking-wide text-amber-900">
                          Expected Claim Outflow
                        </p>
                        <p className="mt-1 font-mono text-lg font-extrabold text-[#D97706]">
                          {formatCompactINR(claimOutflow)}
                        </p>
                        <p className="text-[10px] text-amber-800">
                          ~{Number(stressResult?.expected_monthly_claims_count || 0).toFixed(1)}{" "}
                          Death/PTD claims
                        </p>
                      </div>

                      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
                        <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                          Reinsurance Buffer
                        </p>
                        <p className="mt-1 font-mono text-lg font-extrabold text-[#1E3A8A]">
                          {formatCompactINR(reinsuranceBuf)}
                        </p>
                        <p className="text-[10px] text-slate-500">
                          70% stop-loss tail cover
                        </p>
                      </div>

                      <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
                        <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                          Solvency Ratio
                        </p>
                        <p
                          className={cn(
                            "mt-1 font-mono text-2xl font-extrabold",
                            status === "SURPLUS"
                              ? "text-[#059669]"
                              : status === "BALANCED"
                                ? "text-[#D97706]"
                                : "text-red-600"
                          )}
                        >
                          {solvencyRatio.toFixed(2)}x
                        </p>
                        <p className="text-[10px] text-slate-500">
                          Target ≥ 1.50x SURPLUS
                        </p>
                      </div>

                      <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
                        <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                          Sustainability Status
                        </p>
                        <div className="my-1">
                          <Badge
                            variant={getSustainabilityBadgeVariant(status)}
                            className="px-3 py-1 font-mono text-xs font-extrabold"
                          >
                            {status}
                          </Badge>
                        </div>
                        <p className="text-[10px] text-slate-500">
                          Exposure: ₹
                          {Number(stressResult?.total_exposure_crore || 0).toLocaleString(
                            "en-IN"
                          )}{" "}
                          Cr
                        </p>
                      </div>
                    </div>

                    {/* RESERVE VS LIABILITY VISUAL COMPARISON BAR */}
                    <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#0F1E46]">
                          30-Day Reserve Pool vs Expected Liability Comparison
                        </span>
                        <span className="font-mono text-[11px] font-semibold text-slate-600">
                          Net Margin:{" "}
                          <strong
                            className={cn(
                              Number(stressResult?.operational_margin || 0) >= 0
                                ? "text-[#059669]"
                                : "text-red-600"
                            )}
                          >
                            {formatCompactINR(stressResult?.operational_margin || 0)}
                          </strong>
                        </span>
                      </div>

                      {/* Reserve Bar */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-slate-700">
                            Reserve Capacity (Monthly Pool + 70% Stop-Loss)
                          </span>
                          <span className="font-mono font-bold text-[#059669]">
                            {formatCompactINR(reserveCapacity)}
                          </span>
                        </div>
                        <div
                          role="progressbar"
                          aria-label="Monthly Reserve Capacity"
                          aria-valuenow={Math.min(100, poolPct + treatyPct)}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          className="flex h-5 w-full overflow-hidden rounded-lg border border-slate-200 bg-white p-0.5"
                        >
                          {poolPct > 0 && (
                            <div
                              className="h-full rounded-l bg-[#059669] transition-all duration-300"
                              style={{ width: `${Math.max(2, poolPct)}%` }}
                              title={`Monthly Premium Pool: ${formatINR(monthlyPool)}`}
                            />
                          )}
                          {treatyPct > 0 && (
                            <div
                              className="h-full rounded-r bg-[#1E3A8A] transition-all duration-300"
                              style={{ width: `${Math.max(2, treatyPct)}%` }}
                              title={`70% Reinsurance Stop-Loss Buffer: ${formatINR(reinsuranceBuf)}`}
                            />
                          )}
                        </div>
                      </div>

                      {/* Liability Bar */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-slate-700">
                            Gross Outflow &amp; Ops (Retained Liability:{" "}
                            {formatCompactINR(netRetainedLiability)})
                          </span>
                          <span className="font-mono font-bold text-[#D97706]">
                            {formatCompactINR(claimOutflow + opsCost)}
                          </span>
                        </div>
                        <div
                          role="progressbar"
                          aria-label="Expected Monthly Claim Liability"
                          aria-valuenow={Math.min(100, claimsPct + opsPct)}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          className="flex h-5 w-full overflow-hidden rounded-lg border border-slate-200 bg-white p-0.5"
                        >
                          {claimsPct > 0 && (
                            <div
                              className="h-full rounded-l bg-gradient-to-r from-[#D97706] to-[#EF4444] transition-all duration-300"
                              style={{ width: `${Math.max(2, claimsPct)}%` }}
                              title={`Gross Claim Outflow: ${formatINR(claimOutflow)}`}
                            />
                          )}
                          {opsPct > 0 && (
                            <div
                              className="h-full rounded-r bg-slate-400 transition-all duration-300"
                              style={{ width: `${Math.max(1, opsPct)}%` }}
                              title={`Ops Expense (10%): ${formatINR(opsCost)}`}
                            />
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-4 pt-0.5 text-[10px] text-slate-500">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-2.5 w-2.5 rounded-sm bg-[#059669]" />
                          Monthly Premium Pool
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-2.5 w-2.5 rounded-sm bg-[#1E3A8A]" />
                          70% Stop-Loss Buffer
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-2.5 w-2.5 rounded-sm bg-[#D97706]" />
                          Expected Death + 100% PTD Outflow
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-2.5 w-2.5 rounded-sm bg-slate-400" />
                          10% Admin Ops
                        </span>
                      </div>
                    </div>
                  </>
                );
              })()}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* RISK DISTRIBUTION + CLAIMS FEED */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-[#1E3A8A]" />
              Shift Risk Split (₹3L vs ₹6L Term Cover)
            </CardTitle>
            <CardDescription>
              Click either bar segment to filter the transaction ledger below
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            {totalShifts === 0 ? (
              <div className="flex h-9 w-full items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 text-xs text-slate-500">
                No shift transactions recorded yet
              </div>
            ) : (
              <div className="flex h-9 w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100 shadow-inner">
                {normalCount > 0 && (
                  <div
                    onMouseEnter={() => setHoveredTier("normal")}
                    onMouseLeave={() => setHoveredTier(null)}
                    onClick={() =>
                      setTxFilter(txFilter === "normal" ? "all" : "normal")
                    }
                    className={cn(
                      "flex cursor-pointer items-center justify-center bg-[#059669] text-xs font-bold text-white transition-all duration-300",
                      hoveredTier === "high" ? "opacity-65" : "opacity-100"
                    )}
                    style={{ width: `${displayNormalWidth}%` }}
                  >
                    {normalPct}%
                  </div>
                )}
                {highCount > 0 && (
                  <div
                    onMouseEnter={() => setHoveredTier("high")}
                    onMouseLeave={() => setHoveredTier(null)}
                    onClick={() =>
                      setTxFilter(txFilter === "high" ? "all" : "high")
                    }
                    className={cn(
                      "flex cursor-pointer items-center justify-center bg-gradient-to-r from-[#D97706] to-[#EF4444] text-xs font-bold text-white transition-all duration-300",
                      hoveredTier === "normal" ? "opacity-65" : "opacity-100"
                    )}
                    style={{ width: `${displayHighWidth}%` }}
                  >
                    {highPct}%
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-emerald-900">Normal</span>
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                </div>
                <p className="mt-1 text-2xl font-extrabold text-[#059669]">
                  {normalCount}
                </p>
                <p className="text-[11px] text-emerald-800">₹2 → ₹3,00,000</p>
              </div>

              <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-amber-900">2X Surge</span>
                  <Zap className="h-4 w-4 text-amber-600" />
                </div>
                <p className="mt-1 text-2xl font-extrabold text-[#D97706]">
                  {highCount}
                </p>
                <p className="text-[11px] text-amber-900">₹4 → ₹6,00,000</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-[#059669]" />
              Claim Setu Instant Payout Feed
            </CardTitle>
            <CardDescription>
              Verified Term Life Death &amp; 100% PTD claims with instant IMPS/UPI payout feed
            </CardDescription>
          </CardHeader>
          <CardContent>
            {claims.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-500">
                No claims submitted yet. Test the <strong>Claim Setu</strong> tab to
                verify a claim.
              </div>
            ) : (
              <div className="thin-scrollbar max-h-[260px] space-y-2.5 overflow-y-auto pr-1">
                {claims.map((claim) => {
                  const approved = String(claim.status || "")
                    .toUpperCase()
                    .includes("APPROVED");
                  const claimType = String(claim.claim_type || "DEATH").toUpperCase();
                  const beneficiary =
                    claim.beneficiary_name ||
                    (claimType === "PTD" ? claim.rider_name : claim.nominee_name);
                  return (
                    <div
                      key={claim.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant={approved ? "emerald" : "amber"}>
                            {claim.status}
                          </Badge>
                          <Badge
                            variant={claimType === "PTD" ? "default" : "navy"}
                            className="text-[10px]"
                          >
                            {claimType}
                          </Badge>
                          <Badge variant="outline" className="text-[10px]">
                            Beneficiary: {beneficiary}
                          </Badge>
                          {claim.upi_reference && (
                            <Badge
                              variant="emerald"
                              className="font-mono text-[10px]"
                            >
                              {claim.upi_reference}
                            </Badge>
                          )}
                          <span className="font-mono text-[11px] text-slate-500">
                            {claim.id} • {claim.rider_name} → {beneficiary}
                          </span>
                        </div>
                        <span className="font-bold text-[#0F1E46]">
                          {approved ? formatINR(claim.payout_amount) : "Hold"}
                        </span>
                      </div>
                      <p className="mt-1.5 text-[11px] text-slate-600">
                        {claim.ai_verification}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* LIVE TRANSACTION LEDGER TABLE */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>Pay-As-You-Earn Micro-Transaction Ledger</CardTitle>
              <CardDescription>
                Real-time micro-deductions activating ₹3,00,000 / ₹6,00,000 Term Life
                covers
              </CardDescription>
            </div>

            <div className="flex items-center gap-1.5">
              {[
                { id: "all", label: "All Rides" },
                { id: "high", label: "High Risk (2X)" },
                { id: "normal", label: "Normal" },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTxFilter(item.id)}
                  className={cn(
                    "rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors",
                    txFilter === item.id
                      ? "border-[#0F1E46] bg-[#0F1E46] text-white"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </CardHeader>

        <CardContent>
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-[700px] text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Rider</th>
                  <th className="px-4 py-3">Ride Earning</th>
                  <th className="px-4 py-3">Premium Deducted</th>
                  <th className="px-4 py-3">Risk Level</th>
                  <th className="px-4 py-3 text-right">Term Cover Granted</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {filteredTransactions.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-8 text-center text-slate-500"
                    >
                      No micro-transactions match the current filter.
                    </td>
                  </tr>
                ) : (
                  filteredTransactions.map((tx) => {
                    const riderInfo = riderLookup.get(tx.rider_id);
                    const isHigh = String(tx.risk_level || "")
                      .toUpperCase()
                      .includes("HIGH");
                    return (
                      <tr key={tx.id} className="hover:bg-slate-50/80">
                        <td className="px-4 py-3 font-mono text-[11px] text-slate-500">
                          {formatShortDateTime(tx.created_at)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-bold text-[#0F1E46]">
                            {riderInfo?.name || tx.rider_id}
                          </div>
                          <div className="font-mono text-[10px] text-slate-400">
                            {tx.id} • {tx.rider_id}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-semibold text-slate-800">
                          +{formatINR(tx.ride_earning)}
                        </td>
                        <td className="px-4 py-3 font-bold text-rose-600">
                          -{formatINR(tx.premium_deducted)}
                        </td>
                        <td className="px-4 py-3">
                          <Badge
                            variant={isHigh ? "amber" : "emerald"}
                            className="text-[10px]"
                          >
                            {tx.risk_level}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <span
                            className={cn(
                              "font-extrabold",
                              isHigh ? "text-[#D97706]" : "text-[#059669]"
                            )}
                          >
                            {formatINR(tx.cover_granted)}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
