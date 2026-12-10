import {
  Activity,
  BarChart3,
  CheckCircle2,
  Cpu,
  Database,
  HeartHandshake,
  MessageCircle,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  UserCheck,
  WifiOff,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn, formatINR } from "@/lib/utils";

const NAV_TABS = [
  { id: "rider", label: "Gig-Worker App", icon: Smartphone },
  { id: "claim", label: "Claim Setu", icon: HeartHandshake },
  { id: "insurer", label: "SBI Life Dashboard", icon: BarChart3 },
  { id: "whatsapp", label: "WhatsApp Bot", icon: MessageCircle },
];

export function Navbar({
  health,
  backendOnline,
  checkingHealth,
  onRetryConnection,
  riders,
  selectedRiderId,
  onSelectRider,
  activeTab,
  onSelectTab,
}) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-[#0F1E46] text-white shadow-md">
      <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-teal-600 shadow-lg shadow-emerald-950/40">
              <ShieldCheck className="h-6 w-6 text-white" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold tracking-tight text-white sm:text-xl">
                SBI Life Sachet Kavach
              </h1>
              <p className="text-[11px] font-medium text-indigo-200">
                Pay-As-You-Earn Term Life &amp; Permanent Total Disability (PTD) Protection
              </p>
            </div>
          </div>

          <Badge className="border-indigo-400/40 bg-[#1E3A8A]/80 text-indigo-100">
            IdeationX 3.0 • Insurance for All 2047
          </Badge>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {backendOnline && health ? (
            <div
              className="flex flex-wrap items-center gap-2 rounded-xl border border-emerald-400/35 bg-emerald-950/50 px-3 py-1.5 text-xs text-emerald-100"
              title="Live FastAPI Backend Status"
            >
              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-300">
                <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                {health.storage_mode === "github-pages-sandbox"
                  ? "GitHub Pages"
                  : "Live API"}
              </span>
              <span className="text-emerald-400/50">|</span>
              <span className="inline-flex items-center gap-1 font-mono text-[11px]">
                <Database className="h-3 w-3 text-emerald-300" />
                {health.storage_mode}
              </span>
              <span className="text-emerald-400/50">|</span>
              <span className="inline-flex items-center gap-1 font-mono text-[11px]">
                <Cpu className="h-3 w-3 text-emerald-300" />
                {health.ai_mode}
              </span>
              {health.ml_model && (
                <>
                  <span className="text-emerald-400/50">|</span>
                  <span
                    className="inline-flex items-center gap-1 font-mono text-[11px] text-emerald-200"
                    title={
                      typeof health.ml_train_ms === "number"
                        ? `Shift Risk ML Model (trained in ${health.ml_train_ms} ms)`
                        : "Shift Risk ML Model"
                    }
                  >
                    <Activity className="h-3 w-3 text-emerald-300" />
                    {health.ml_model}
                  </span>
                </>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-xl border border-amber-400/40 bg-amber-950/60 px-3 py-1.5 text-xs text-amber-100">
              <WifiOff className="h-3.5 w-3.5 text-amber-300" />
              <span>Backend Offline</span>
              <Button
                size="sm"
                variant="outline"
                onClick={onRetryConnection}
                disabled={checkingHealth}
                className="h-6 border-amber-300/40 bg-amber-900/50 px-2 text-[11px] text-amber-100 hover:bg-amber-800/70"
              >
                <RefreshCw className={`h-3 w-3 ${checkingHealth ? "animate-spin" : ""}`} />
                Retry
              </Button>
            </div>
          )}

          <div className="flex items-center gap-2 rounded-xl border border-indigo-400/35 bg-[#1E3A8A]/70 px-2.5 py-1">
            <UserCheck className="h-4 w-4 shrink-0 text-emerald-300" />
            <label htmlFor="global-rider-select" className="sr-only">
              Active Gig Rider
            </label>
            <select
              id="global-rider-select"
              value={selectedRiderId}
              onChange={(e) => onSelectRider(e.target.value)}
              disabled={riders.length === 0}
              className="max-w-[240px] bg-transparent pr-1 text-xs font-semibold text-white focus:outline-none disabled:opacity-60"
            >
              {riders.length === 0 ? (
                <option value="" className="text-slate-900">
                  No riders loaded
                </option>
              ) : (
                riders.map((rider) => (
                  <option key={rider.id} value={rider.id} className="text-slate-900">
                    {rider.name} ({rider.id}) •{" "}
                    {String(rider.policy_status || "").toUpperCase() === "CLAIM_SETTLED"
                      ? "CLAIM SETTLED"
                      : formatINR(rider.active_cover)}
                  </option>
                ))
              )}
            </select>
            {backendOnline && (
              <CheckCircle2 className="hidden h-3.5 w-3.5 shrink-0 text-emerald-300 sm:block" />
            )}
          </div>
        </div>
      </div>

      <div className="border-t border-white/10 bg-[#0B1736]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-2 sm:px-6">
          <nav aria-label="Command Center Tabs" className="max-w-full">
            <div
              role="tablist"
              aria-label="Workspace sections"
              className="flex flex-wrap items-center gap-1.5"
            >
              {NAV_TABS.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => onSelectTab(tab.id)}
                    className={cn(
                      "inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-all duration-150 sm:gap-2 sm:px-3.5 sm:text-sm",
                      isActive
                        ? "bg-white text-[#0F1E46] shadow-sm"
                        : "text-indigo-200 hover:bg-white/10 hover:text-white"
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="whitespace-nowrap">{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </nav>

          <span className="hidden items-center gap-1.5 text-[11px] text-emerald-300 xl:inline-flex">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            Strictly Term Life &amp; Permanent Total Disability (PTD) Protection (₹2 → ₹3L • ₹4 → ₹6L Night/Rain Boost)
          </span>
        </div>
      </div>
    </header>
  );
}
