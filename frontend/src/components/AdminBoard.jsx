import { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  IndianRupee,
  RefreshCw,
  ShieldCheck,
  Users,
  Zap,
} from "lucide-react";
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
          onClick={onRefresh}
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
