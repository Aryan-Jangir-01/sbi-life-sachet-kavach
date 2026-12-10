import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Award,
  CheckCircle2,
  CloudRain,
  Compass,
  Cpu,
  History,
  Loader2,
  MapPin,
  Moon,
  Navigation,
  ShieldCheck,
  Sun,
  Wallet,
  Wind,
  Zap,
} from "lucide-react";
import {
  completeRide,
  getRiderTransactions,
  getWeatherPreview,
} from "@/lib/api";
import {
  CITY_HUBS,
  COVER_TIERS,
  RIDE_EARNING_PRESETS,
} from "@/lib/constants";
import { cn, formatINR, formatShortDateTime } from "@/lib/utils";
import { LeafletRiskMap } from "@/components/LeafletRiskMap";
import { VoiceOnboard } from "@/components/VoiceOnboard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";

/** Parse and clamp an ML risk score into [0, 1], returning null when absent or invalid. */
function parseRiskScore(value) {
  if (value === null || value === undefined || value === "") return null;
  const num = Number(value);
  if (!Number.isFinite(num)) return null;
  return Math.min(1, Math.max(0, num));
}

export function RiderApp({
  selectedRider,
  backendOnline,
  onSelectRider,
  onRiderCreated,
  onRiderUpdated,
  onDataChanged,
}) {
  const [isRainOrNight, setIsRainOrNight] = useState(false);
  const [rideEarning, setRideEarning] = useState(70);
  const [completingRide, setCompletingRide] = useState(false);
  const [rideFeedback, setRideFeedback] = useState(null);
  const [rideError, setRideError] = useState(null);
  const [coverFlash, setCoverFlash] = useState(false);

  const [transactions, setTransactions] = useState([]);
  const [loadingTxns, setLoadingTxns] = useState(false);

  const [selectedHub, setSelectedHub] = useState(CITY_HUBS[0]);
  const [weatherPreview, setWeatherPreview] = useState(null);
  const [loadingWeather, setLoadingWeather] = useState(false);

  useEffect(() => {
    setRideFeedback(null);
    setRideError(null);
  }, [selectedRider?.id]);

  const loadTransactions = useCallback(async (riderId) => {
    setLoadingTxns(true);
    try {
      const res = await getRiderTransactions(riderId);
      setTransactions(Array.isArray(res?.transactions) ? res.transactions : []);
    } catch {
      setTransactions([]);
    } finally {
      setLoadingTxns(false);
    }
  }, []);

  useEffect(() => {
    if (!selectedRider?.id || !backendOnline) {
      setTransactions([]);
      return;
    }
    void loadTransactions(selectedRider.id);
  }, [selectedRider?.id, backendOnline, loadTransactions]);

  useEffect(() => {
    if (!backendOnline) return;
    let cancelled = false;
    setLoadingWeather(true);
    void getWeatherPreview({
      lat: selectedHub.lat,
      lon: selectedHub.lon,
      isRainOrNight,
      city: selectedHub.name,
    })
      .then((res) => {
        if (!cancelled) setWeatherPreview(res);
      })
      .catch(() => {
        if (!cancelled) setWeatherPreview(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingWeather(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedHub.lat, selectedHub.lon, selectedHub.name, isRainOrNight, backendOnline]);

  const handleCompleteRide = async () => {
    if (!selectedRider) return;
    setRideError(null);
    setCompletingRide(true);
    try {
      const res = await completeRide({
        rider_id: selectedRider.id,
        ride_earning: rideEarning,
        is_rain_or_night: isRainOrNight,
        lat: selectedHub.lat,
        lon: selectedHub.lon,
        city: selectedHub.name,
      });
      setRideFeedback(res);
      onRiderUpdated(res.rider);
      setTransactions((prev) => [res.transaction, ...prev]);
      onDataChanged();
      setCoverFlash(true);
      window.setTimeout(() => setCoverFlash(false), 1800);
    } catch (err) {
      setRideError(
        err instanceof Error ? err.message : "Unable to complete simulated delivery."
      );
    } finally {
      setCompletingRide(false);
    }
  };

  const activeCover = Number(selectedRider?.active_cover || 0);
  const isSettled =
    String(selectedRider?.policy_status || "").toUpperCase() === "CLAIM_SETTLED";
  const isSurgeCover = activeCover >= COVER_TIERS.highRiskCover;
  const displayedWeatherText =
    weatherPreview?.weather_condition ??
    (isRainOrNight ? "Heavy Rain & Late Night Shift" : "Clear Day Shift");
  const fallbackRiskScore = isRainOrNight ? 0.88 : 0.24;
  const displayedRiskScore =
    parseRiskScore(weatherPreview?.risk_score) ?? fallbackRiskScore;
  const riskPercent = Math.round(displayedRiskScore * 100);
  const displayedMlModel =
    typeof weatherPreview?.ml_model === "string" && weatherPreview.ml_model.trim()
      ? weatherPreview.ml_model.trim()
      : "GradientBoostingClassifier";
  const isElevatedMlRisk = isRainOrNight || displayedRiskScore >= 0.5;
  const nextDeduction =
    weatherPreview?.deduction ??
    (isRainOrNight ? COVER_TIERS.highRiskPremium : COVER_TIERS.normalPremium);
  const nextCoverAmount =
    weatherPreview?.cover_granted ??
    (isRainOrNight ? COVER_TIERS.highRiskCover : COVER_TIERS.normalCover);
  const feedbackRiskScore = parseRiskScore(rideFeedback?.risk?.risk_score);

  const phoneClockText = isRainOrNight
    ? "23:30 IST (Night Shift)"
    : `${new Date().toLocaleTimeString("en-IN", {
        timeZone: "Asia/Kolkata",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      })} IST`;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* LEFT: MOBILE PHONE PARTNER SIMULATOR */}
      <div className="lg:col-span-5">
        <div className="mx-auto max-w-[430px] rounded-[2.6rem] border-[6px] border-[#0F172A] bg-[#0F172A] p-2 shadow-2xl shadow-slate-900/25">
          <div className="relative overflow-hidden rounded-[2.1rem] bg-slate-50">
            <div className="flex items-center justify-between bg-[#0F1E46] px-5 pb-2 pt-2.5 text-[11px] font-semibold text-white">
              <span>{phoneClockText}</span>
              <div className="h-4 w-24 rounded-full border border-slate-700/60 bg-slate-950/90" />
              <span className="flex items-center gap-1 text-emerald-300">
                <span>5G</span>
                <span className="inline-block h-2.5 w-4 rounded-sm border border-emerald-300 p-[1px]">
                  <span className="block h-full w-3/4 bg-emerald-400" />
                </span>
              </span>
            </div>

            <div className="bg-gradient-to-r from-[#0F1E46] to-[#1E3A8A] px-4 pb-4 pt-2 text-white">
              <div className="flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="rounded bg-white/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                      Zomato / Swiggy Partner
                    </span>
                    <span className="text-[10px] text-indigo-200">Sachet Kavach</span>
                  </div>
                  <h2 className="mt-1 text-sm font-bold">
                    {selectedRider
                      ? `Namaste, ${selectedRider.name}`
                      : "Sachet Kavach Partner App"}
                  </h2>
                  <p className="font-mono text-[11px] text-indigo-200">
                    {selectedRider ? selectedRider.id : "Voice-Onboard Below"}
                  </p>
                </div>

                <div className="rounded-xl bg-white/10 px-3 py-1.5 text-right backdrop-blur-sm">
                  <div className="flex items-center justify-end gap-1 text-[10px] text-indigo-200">
                    <Wallet className="h-3 w-3" />
                    Earnings
                  </div>
                  <div className="text-sm font-bold text-white">
                    {selectedRider ? formatINR(selectedRider.total_earnings) : "₹0"}
                  </div>
                </div>
              </div>
            </div>

            <div className="thin-scrollbar max-h-[760px] space-y-4 overflow-y-auto p-4">
              {/* Glowing Cover Badge */}
              <div
                className={cn(
                  "rounded-2xl p-4 text-white transition-all duration-500",
                  isSettled
                    ? "bg-gradient-to-br from-slate-700 via-slate-800 to-[#0F1E46]"
                    : isSurgeCover
                      ? "bg-gradient-to-br from-[#059669] via-[#047857] to-[#D97706] animate-surge-pulse"
                      : "bg-gradient-to-br from-[#059669] to-[#10B981] animate-cover-pulse",
                  coverFlash && !isSettled && "scale-[1.02] ring-4 ring-emerald-300"
                )}
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-start gap-2.5">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/20 backdrop-blur-sm">
                      {isSettled ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-300" />
                      ) : isSurgeCover ? (
                        <Zap className="h-4 w-4 text-amber-200" />
                      ) : (
                        <ShieldCheck className="h-4 w-4 text-white" />
                      )}
                    </div>
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wider text-white/85">
                        SBI Life Sachet Kavach Term Life &amp; PTD Cover
                      </p>
                      <p className="text-sm font-extrabold leading-snug">
                        {isSettled
                          ? `Claim Settled: ${formatINR(activeCover)} Paid Out`
                          : activeCover > 0
                            ? isSurgeCover
                              ? `Active Term Life & PTD Cover: ${formatINR(activeCover)} (2X Night/Rain Boost)`
                              : `Active Term Life & PTD Cover: ${formatINR(activeCover)}`
                            : "Policy Ready"}
                      </p>
                    </div>
                  </div>
                  {isSettled && (
                    <Badge className="shrink-0 border-amber-300/60 bg-amber-500/25 text-[10px] font-bold text-amber-100">
                      CLAIM SETTLED
                    </Badge>
                  )}
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/20 pt-2.5 text-[11px] text-white/90">
                  <span>
                    Nominee:{" "}
                    <strong>
                      {selectedRider
                        ? `${selectedRider.nominee_name} (${selectedRider.nominee_relation})`
                        : "—"}
                    </strong>
                  </span>
                  <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-semibold">
                    {selectedRider
                      ? `${selectedRider.rides_completed} Rides • ${
                          isSettled ? "CLAIM SETTLED" : selectedRider.policy_status
                        }`
                      : "ACTIVE"}
                  </span>
                </div>
              </div>

              {/* Rain / Night Shift Toggle + Complete Delivery */}
              <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
                <div
                  className={cn(
                    "flex items-center justify-between gap-3 rounded-xl border p-2.5 transition-colors",
                    isRainOrNight
                      ? "border-amber-300 bg-amber-50/90"
                      : "border-slate-200 bg-slate-50"
                  )}
                >
                  <div className="flex items-center gap-2.5">
                    <div
                      className={cn(
                        "flex h-8 w-8 items-center justify-center rounded-lg",
                        isRainOrNight
                          ? "bg-amber-500 text-white"
                          : "bg-slate-200 text-slate-700"
                      )}
                    >
                      {isRainOrNight ? (
                        <CloudRain className="h-4 w-4" />
                      ) : (
                        <Moon className="h-4 w-4" />
                      )}
                    </div>
                    <div>
                      <p className="text-xs font-bold text-[#0F1E46]">
                        Heavy Rain / Late Night Shift
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {isRainOrNight
                          ? `2X Boost Active (₹${COVER_TIERS.highRiskPremium} → ${formatINR(COVER_TIERS.highRiskCover)})`
                          : `Normal Shift (₹${COVER_TIERS.normalPremium} → ${formatINR(COVER_TIERS.normalCover)})`}
                      </p>
                    </div>
                  </div>
                  <Switch
                    checked={isRainOrNight}
                    onCheckedChange={setIsRainOrNight}
                    disabled={isSettled}
                    variant="amber"
                    aria-label="Toggle Heavy Rain or Night Shift"
                  />
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-500">
                    Delivery Payout:
                  </span>
                  <div className="flex items-center gap-1.5">
                    {RIDE_EARNING_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        disabled={isSettled}
                        onClick={() => setRideEarning(preset)}
                        className={cn(
                          "rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                          rideEarning === preset
                            ? "border-[#0F1E46] bg-[#0F1E46] text-white"
                            : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                        )}
                      >
                        +₹{preset}
                      </button>
                    ))}
                  </div>
                </div>

                <Button
                  variant={isRainOrNight ? "amber" : "emerald"}
                  size="lg"
                  className="w-full font-bold"
                  disabled={!selectedRider || completingRide || !backendOnline || isSettled}
                  onClick={handleCompleteRide}
                >
                  {isSettled ? (
                    <>
                      <CheckCircle2 className="h-4 w-4" />
                      Policy Settled — Deliveries Closed
                    </>
                  ) : completingRide ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Deducting Micro-Premium...
                    </>
                  ) : (
                    <>
                      <Zap className="h-4 w-4" />
                      Complete Delivery (+₹{rideEarning})
                    </>
                  )}
                </Button>

                {isSettled && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900">
                    <strong>CLAIM SETTLED:</strong> Term Life &amp; PTD benefit has already been
                    disbursed for {selectedRider?.name}. New per-ride micro-deductions are disabled.
                  </div>
                )}

                {rideFeedback && (
                  <div className="animate-fade-slide-up rounded-xl border border-emerald-200 bg-emerald-50 p-2.5 text-xs text-emerald-900">
                    <div className="flex items-center justify-between font-bold">
                      <span className="flex items-center gap-1.5">
                        <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                        Deducted: {formatINR(rideFeedback.transaction.premium_deducted)}
                      </span>
                      <Badge
                        variant={
                          rideFeedback.transaction.risk_level.includes("HIGH")
                            ? "amber"
                            : "emerald"
                        }
                      >
                        {rideFeedback.transaction.risk_level}
                      </Badge>
                    </div>
                    <p className="mt-1 text-[11px] text-emerald-800">
                      Term Life &amp; PTD Cover updated to{" "}
                      <strong>{formatINR(rideFeedback.rider.active_cover)}</strong>.
                    </p>
                    {rideFeedback.risk &&
                      (rideFeedback.risk.weather_condition ||
                        feedbackRiskScore !== null) && (
                        <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5 border-t border-emerald-200/80 pt-1.5 text-[10px] text-emerald-900">
                          {rideFeedback.risk.weather_condition && (
                            <span className="inline-flex items-center gap-1 font-medium">
                              <CloudRain className="h-3 w-3 shrink-0 text-emerald-700" />
                              {rideFeedback.risk.weather_condition}
                            </span>
                          )}
                          {feedbackRiskScore !== null && (
                            <span className="rounded-md bg-white/85 px-1.5 py-0.5 font-mono font-semibold text-emerald-800 ring-1 ring-emerald-200">
                              ML Risk: {Math.round(feedbackRiskScore * 100)}% (
                              {feedbackRiskScore.toFixed(2)})
                              {rideFeedback.risk.ml_model
                                ? ` • ${rideFeedback.risk.ml_model}`
                                : ""}
                            </span>
                          )}
                        </div>
                      )}
                  </div>
                )}

                {rideError && (
                  <div className="rounded-xl border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">
                    {rideError}
                  </div>
                )}
              </div>

              {/* Voice Onboarding Card */}
              <VoiceOnboard
                backendOnline={backendOnline}
                onRiderCreated={onRiderCreated}
                onSelectRider={onSelectRider}
                onDataChanged={onDataChanged}
              />

              {/* Pay-As-You-Earn Micro Ledger */}
              <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
                <div className="mb-2.5 flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <History className="h-4 w-4 text-[#1E3A8A]" />
                    <h3 className="text-xs font-bold text-[#0F1E46]">
                      Pay-As-You-Earn Micro Passbook
                    </h3>
                  </div>
                  <Badge variant="emerald">{transactions.length} rides</Badge>
                </div>

                {loadingTxns ? (
                  <div className="flex items-center justify-center py-4 text-xs text-slate-400">
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                    Loading ledger...
                  </div>
                ) : transactions.length === 0 ? (
                  <p className="rounded-xl bg-slate-50 py-3 text-center text-[11px] text-slate-500">
                    No rides recorded yet. Tap &ldquo;Complete Delivery&rdquo; above to
                    upgrade from ₹2L starter cover to ₹3L / ₹6L Term Life &amp; PTD cover.
                  </p>
                ) : (
                  <div className="thin-scrollbar max-h-52 space-y-2 overflow-y-auto pr-1">
                    {transactions.slice(0, 8).map((tx) => {
                      const isHigh = String(tx.risk_level || "")
                        .toUpperCase()
                        .includes("HIGH");
                      return (
                        <div
                          key={tx.id}
                          className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-2.5 py-2 text-[11px]"
                        >
                          <div>
                            <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                              <span>+{formatINR(tx.ride_earning)} ride</span>
                              <span className="text-slate-300">•</span>
                              <span className="text-rose-600">
                                -{formatINR(tx.premium_deducted)} Sachet fee
                              </span>
                            </div>
                            <p className="text-[10px] text-slate-500">
                              {tx.risk_level} • {formatShortDateTime(tx.created_at)}
                            </p>
                          </div>
                          <Badge
                            variant={isHigh ? "amber" : "emerald"}
                            className="text-[10px]"
                          >
                            {formatINR(tx.cover_granted)}
                          </Badge>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-center bg-slate-50 pb-2.5 pt-1">
              <div className="h-1 w-28 rounded-full bg-slate-300" />
            </div>
          </div>
        </div>
      </div>

      {/* RIGHT: LIVE OPENSTREETMAP + RISK ENGINE + DIGITAL CERTIFICATE */}
      <div className="space-y-5 lg:col-span-7">
        <Card className="overflow-hidden">
          <CardHeader className="pb-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-[#059669]" />
                  Live Delivery Hub &amp; Risk Engine Telemetry
                </CardTitle>
                <CardDescription>
                  OpenStreetMap shift zone &amp; live Open-Meteo weather driving dynamic
                  ₹2 / ₹4 Term Life &amp; PTD pricing
                </CardDescription>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {CITY_HUBS.map((hub) => (
                  <button
                    key={hub.id}
                    type="button"
                    onClick={() => setSelectedHub(hub)}
                    className={cn(
                      "rounded-lg border px-2.5 py-1 text-xs font-semibold transition-all",
                      selectedHub.id === hub.id
                        ? "border-[#0F1E46] bg-[#0F1E46] text-white shadow-sm"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    )}
                  >
                    {hub.name}
                  </button>
                ))}
              </div>
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            <div className="relative">
              <LeafletRiskMap
                hub={selectedHub}
                isHighRisk={isRainOrNight}
                weatherCondition={displayedWeatherText}
                riskScore={displayedRiskScore}
                activeCoverAmount={activeCover}
                riderName={selectedRider?.name || "Gig Partner"}
              />

              <div className="pointer-events-none absolute right-3 top-3 z-[400] flex flex-col items-end gap-1.5">
                <Badge
                  variant={isRainOrNight ? "amber" : "emerald"}
                  className="shadow-md backdrop-blur"
                >
                  {isRainOrNight ? (
                    <AlertTriangle className="h-3.5 w-3.5" />
                  ) : (
                    <Sun className="h-3.5 w-3.5" />
                  )}
                  {loadingWeather ? "Syncing Weather..." : displayedWeatherText}
                </Badge>
                <span className="rounded-full bg-[#0F1E46]/85 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-white shadow">
                  {selectedHub.lat.toFixed(4)}, {selectedHub.lon.toFixed(4)}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-white p-2.5">
                <p className="flex items-center gap-1 text-[10px] font-semibold uppercase text-slate-400">
                  <CloudRain className="h-3 w-3 text-sky-600" />
                  Precipitation
                </p>
                <p className="mt-0.5 font-mono text-sm font-bold text-slate-900">
                  {weatherPreview
                    ? `${weatherPreview.precipitation_mm.toFixed(1)} mm/h`
                    : isRainOrNight
                      ? "18.5 mm/h"
                      : "0.0 mm/h"}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-2.5">
                <p className="flex items-center gap-1 text-[10px] font-semibold uppercase text-slate-400">
                  <Wind className="h-3 w-3 text-indigo-600" />
                  Wind Speed
                </p>
                <p className="mt-0.5 font-mono text-sm font-bold text-slate-900">
                  {weatherPreview
                    ? `${weatherPreview.wind_speed_kmh.toFixed(1)} km/h`
                    : isRainOrNight
                      ? "34.0 km/h"
                      : "10.2 km/h"}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-2.5">
                <p className="flex items-center gap-1 text-[10px] font-semibold uppercase text-slate-400">
                  <Compass className="h-3 w-3 text-emerald-600" />
                  Next Ride Fee
                </p>
                <p className="mt-0.5 font-mono text-sm font-bold text-slate-900">
                  ₹{nextDeduction}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-2.5">
                <p className="flex items-center gap-1 text-[10px] font-semibold uppercase text-slate-400">
                  <Navigation className="h-3 w-3 text-amber-600" />
                  Temperature
                </p>
                <p className="mt-0.5 font-mono text-sm font-bold text-slate-900">
                  {weatherPreview
                    ? `${weatherPreview.temperature_c.toFixed(1)} °C`
                    : "27.2 °C"}
                </p>
              </div>
            </div>

            <div
              className={cn(
                "rounded-xl border p-3 transition-colors",
                isElevatedMlRisk
                  ? "border-amber-200 bg-amber-50/60"
                  : "border-emerald-200/80 bg-slate-50/90"
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0F1E46]">
                    <Activity
                      className={cn(
                        "h-3.5 w-3.5",
                        isElevatedMlRisk ? "text-amber-600" : "text-[#059669]"
                      )}
                    />
                    ML Shift Exposure
                  </span>
                  <Badge
                    variant={isElevatedMlRisk ? "amber" : "default"}
                    className="font-mono text-[10px]"
                  >
                    <Cpu className="h-3 w-3" />
                    {displayedMlModel}
                  </Badge>
                </div>

                <div className="flex items-center gap-2 font-mono text-xs">
                  <span
                    className={cn(
                      "font-extrabold",
                      isElevatedMlRisk ? "text-amber-700" : "text-[#059669]"
                    )}
                  >
                    {riskPercent}% ({displayedRiskScore.toFixed(2)})
                  </span>
                  <span className="rounded-md bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 ring-1 ring-slate-200">
                    {isRainOrNight
                      ? "2X Surge Boost"
                      : isElevatedMlRisk
                        ? "Elevated Weather"
                        : "Normal Shift"}
                  </span>
                </div>
              </div>

              <div
                role="progressbar"
                aria-label="ML Shift Exposure Score"
                aria-valuenow={riskPercent}
                aria-valuemin={0}
                aria-valuemax={100}
                className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-200/90"
              >
                <div
                  className={cn(
                    "h-full rounded-full transition-all duration-500 ease-out",
                    isElevatedMlRisk
                      ? "bg-gradient-to-r from-amber-500 to-orange-500"
                      : "bg-gradient-to-r from-[#059669] to-teal-400"
                  )}
                  style={{ width: `${Math.max(4, riskPercent)}%` }}
                />
              </div>

              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500">
                <span>
                  Term Life &amp; PTD Cover Tier:{" "}
                  <strong className="text-slate-700">
                    {formatINR(nextCoverAmount)}
                  </strong>{" "}
                  (₹{nextDeduction} micro-premium)
                </span>
                <span className="font-mono text-slate-400">
                  {weatherPreview?.source
                    ? `Source: ${weatherPreview.source}`
                    : "Telemetry: local-fallback"}
                </span>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Live Digital Micro-Policy Certificate */}
        <Card className="border-indigo-200/80 bg-gradient-to-br from-white via-slate-50 to-indigo-50/40">
          <CardHeader className="pb-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0F1E46] text-white">
                  <Award className="h-5 w-5 text-emerald-300" />
                </div>
                <div>
                  <CardTitle>SBI Life Sachet Kavach Micro-Policy</CardTitle>
                  <CardDescription>
                    Instant Paperless Term Life &amp; Permanent Total Disability (PTD) Coverage
                  </CardDescription>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {isSettled && (
                  <Badge variant="amber" className="font-bold">
                    CLAIM SETTLED
                  </Badge>
                )}
                <Badge
                  variant={activeCover > 0 ? "emerald" : "outline"}
                  className="font-mono"
                >
                  {selectedRider?.id || "NO-POLICY"}
                </Badge>
              </div>
            </div>
          </CardHeader>

          <CardContent className="pt-2">
            {selectedRider ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-3">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                      Policyholder
                    </p>
                    <p className="mt-0.5 text-sm font-bold text-[#0F1E46]">
                      {selectedRider.name} ({selectedRider.age} yrs)
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                      Nominee Beneficiary
                    </p>
                    <p className="mt-0.5 text-sm font-bold text-slate-800">
                      {selectedRider.nominee_name} ({selectedRider.nominee_relation})
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                      Policy Status
                    </p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                      {isSettled ? (
                        <Badge variant="amber" className="text-[11px] font-bold">
                          CLAIM SETTLED
                        </Badge>
                      ) : (
                        <span className="text-sm font-bold text-[#059669]">
                          {selectedRider.policy_status}
                        </span>
                      )}
                      <span className="text-xs font-semibold text-slate-500">
                        • {selectedRider.rides_completed} rides
                      </span>
                    </div>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                      Active Term Life &amp; PTD Cover
                    </p>
                    <p
                      className={cn(
                        "mt-0.5 text-base font-extrabold",
                        isSurgeCover ? "text-[#D97706]" : "text-[#059669]"
                      )}
                    >
                      {formatINR(selectedRider.active_cover)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                      Total Premiums Paid
                    </p>
                    <p className="mt-0.5 font-mono text-sm font-bold text-slate-800">
                      {formatINR(selectedRider.total_premium_paid)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                      Total Ride Earnings
                    </p>
                    <p className="mt-0.5 font-mono text-sm font-bold text-slate-800">
                      {formatINR(selectedRider.total_earnings)}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span>
                    Coverage Scope:{" "}
                    <strong>
                      Term Life Death Benefit &amp; 100% Permanent Total Disability (PTD) Only
                    </strong>
                  </span>
                  <span className="font-mono text-[#1E3A8A]">
                    SBI Life Sachet Kavach • IdeationX 3.0
                  </span>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-300 bg-white/60 p-6 text-center text-sm text-slate-500">
                Select or voice-onboard a gig partner to preview their Sachet Kavach
                Micro-Policy.
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
