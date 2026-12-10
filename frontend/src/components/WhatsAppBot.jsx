import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BadgeCheck,
  Check,
  CheckCheck,
  CloudRain,
  Copy,
  Download,
  HeartHandshake,
  Languages,
  Loader2,
  MessageCircle,
  Moon,
  QrCode,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Zap,
} from "lucide-react";
import {
  downloadRiderCoi,
  simulateWhatsApp,
  verifyCoiQr,
} from "@/lib/api";
import { computeStaticCoiSig } from "@/lib/staticEngine";
import { COVER_TIERS } from "@/lib/constants";
import { cn, formatINR } from "@/lib/utils";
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

const WHATSAPP_LANGUAGES = [
  { code: "hi", label: "Hindi (हिंदी)" },
  { code: "hinglish", label: "Hinglish" },
  { code: "mr", label: "Marathi (मराठी)" },
  { code: "ta", label: "Tamil (தமிழ்)" },
  { code: "en", label: "English" },
];

const QUICK_REPLY_PILLS = [
  {
    action: "status",
    label: "Mera Cover Check",
    hint: "Live Term Life & PTD balance",
  },
  {
    action: "start_shift",
    label: "Shift Start (+Rs 75)",
    hint: "Simulate ride micro-deduction",
  },
  {
    action: "nominee_card",
    label: "Nominee SOS Card Bhejein",
    hint: "Sec-39 card + Official COI",
  },
  {
    action: "claim_help",
    label: "Claim Kaise Karein?",
    hint: "Death & 100% PTD Claim Setu",
  },
];

function buildWelcomeText(rider, lang) {
  const name = rider?.name || "Partner";
  const id = rider?.id || "RIDER-101";
  const cover = formatINR(rider?.active_cover || 0);
  const greetings = {
    hi: `नमस्ते ${name} जी! SBI Life Sachet Kavach Official WhatsApp Bot में आपका स्वागत है। आपकी पॉलिसी ${id} (टर्म लाइफ और 100% PTD कवर: ${cover}) जुड़ी हुई है। नीचे दिए गए बटन दबाएं या अपना संदेश लिखें।`,
    hinglish: `Namaste ${name} ji! SBI Life Sachet Kavach Official Bot mein aapka swagat hai. Policy ${id} (Term Life Death & 100% PTD Cover: ${cover}) connected hai. Neeche quick reply pill tap karein ya apna message type karein.`,
    mr: `नमस्कार ${name}! SBI Life Sachet Kavach Official Bot मध्ये स्वागत आहे. तुमची पॉलिसी ${id} (टर्म लाइफ आणि 100% PTD संरक्षण: ${cover}) जोडलेली आहे. खालील बटण निवडा किंवा संदेश टाइप करा.`,
    ta: `வணக்கம் ${name}! SBI Life Sachet Kavach Official Bot-க்கு வரவேற்கிறோம். பாலிசி ${id} (டர்ம் லைஃப் & 100% PTD கவர்: ${cover}) இணைக்கப்பட்டுள்ளது. கீழே உள்ள பட்டனைத் தட்டவும் அல்லது செய்தி அனுப்பவும்.`,
    en: `Welcome ${name}! You are connected to the verified SBI Life Sachet Kavach Official WhatsApp Bot. Policy ${id} (Term Life Death & 100% PTD Cover: ${cover}) is linked. Tap a quick action below or type a message.`,
  };
  return greetings[lang] || greetings.hinglish;
}

function extractReplyTextFromResponse(res) {
  if (Array.isArray(res?.bot_messages) && res.bot_messages.length > 0) {
    const parts = res.bot_messages
      .map((item) => {
        if (typeof item === "string") return item.trim();
        if (item && typeof item === "object") {
          return String(item.text ?? item.message ?? item.reply_text ?? "").trim();
        }
        return "";
      })
      .filter(Boolean);
    if (parts.length > 0) return parts.join("\n\n");
  }
  return (
    res?.reply_text ||
    res?.message ||
    res?.reply ||
    res?.bot_reply ||
    "WhatsApp reply received."
  );
}

function classifyTextIntent(rawText) {
  const text = String(rawText || "").trim().toLowerCase();
  if (
    /(shift|ride|delivery|start|shuru|chal|kamai|75|boost|rain|night|baarish|raat|paani|शिफ्ट|राइड|शुरू|बारिश|रात|ஷிப்ட்|மழை)/i.test(
      text
    )
  ) {
    return "start_shift";
  }
  if (
    /(nominee|card|sos|coi|certificate|pdf|qr|patni|wife|mother|maa|family|parivar|bhej|share|sec.?39|kagaz|नॉमिनी|कार्ड|परिवार|प्रमाणपत्र|நாமினி|அட்டை)/i.test(
      text
    )
  ) {
    return "nominee_card";
  }
  if (
    /(claim|setu|death|mrityu|dehaant|nidhan|ptd|disability|viklang|divyang|paralysis|payout|upi|imps|kaise|help|madad|sahayata|क्लेम|दावा|मृत्यु|विकलांग|दिव्यांग|मदद|கிளைம்|உதவி)/i.test(
      text
    )
  ) {
    return "claim_help";
  }
  return "status";
}

function formatMsgTime(isoOrDate) {
  const d = isoOrDate ? new Date(isoOrDate) : new Date();
  if (Number.isNaN(d.getTime())) return "Now";
  return d.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

function QrMatrixSeal({ value, size = 76 }) {
  const matrix = useMemo(() => {
    const n = 15;
    const isFinder = (r, c, fr, fc) => {
      const dr = r - fr;
      const dc = c - fc;
      if (dr < 0 || dr >= 5 || dc < 0 || dc >= 5) return null;
      if (dr === 0 || dr === 4 || dc === 0 || dc === 4) return true;
      if (dr === 2 && dc === 2) return true;
      return false;
    };
    let seed = 0x9e3779b9;
    const str = String(value || "SBIL-COI");
    for (let i = 0; i < str.length; i += 1) {
      seed = Math.imul(seed ^ str.charCodeAt(i), 0x85ebca6b) >>> 0;
    }
    const cells = [];
    for (let r = 0; r < n; r += 1) {
      for (let c = 0; c < n; c += 1) {
        const f =
          isFinder(r, c, 0, 0) ??
          isFinder(r, c, 0, n - 5) ??
          isFinder(r, c, n - 5, 0);
        let on = false;
        if (f !== null) {
          on = f;
        } else {
          seed = Math.imul(seed ^ (r * 19 + c * 7), 0x27d4eb2d) >>> 0;
          on = (seed & 1) === 1;
        }
        if (on) cells.push(`${r}-${c}`);
      }
    }
    return { n, cells };
  }, [value]);

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${matrix.n} ${matrix.n}`}
      className="rounded-lg border border-slate-200 bg-white p-1 shadow-inner"
      role="img"
      aria-label="Section-39 Policy QR Verification Seal"
    >
      <rect width={matrix.n} height={matrix.n} fill="#FFFFFF" />
      {matrix.cells.map((key) => {
        const [r, c] = key.split("-").map(Number);
        return (
          <rect
            key={key}
            x={c}
            y={r}
            width={0.92}
            height={0.92}
            rx={0.12}
            fill="#0F1E46"
          />
        );
      })}
    </svg>
  );
}

function buildShareTextFallback(card, rider) {
  const policyId = card?.policy_id || rider?.id || "RIDER-101";
  const holder = card?.policyholder_name || rider?.name || "Policyholder";
  const nominee = card?.nominee_name || rider?.nominee_name || "Nominee";
  const relation = card?.nominee_relation || rider?.nominee_relation || "Family";
  const cover = formatINR(card?.active_cover ?? rider?.active_cover ?? 0);
  const status = card?.policy_status || rider?.policy_status || "ACTIVE";
  const sig =
    card?.verification_sig ||
    computeStaticCoiSig(policyId, card?.active_cover ?? rider?.active_cover ?? 0, status);

  return [
    "*SBI Life Sachet Kavach — Sec-39 Nominee SOS Card*",
    `Policy ID: ${policyId}`,
    `Policyholder: ${holder}`,
    `Registered Nominee (Sec 39): ${nominee} (${relation})`,
    `Active Term Life & 100% PTD Cover: ${cover}`,
    `Policy Status: ${status}`,
    `Verification Seal: ${sig}`,
    "Claim Setu: Instant IMPS/UPI payout for Term Life Death or 100% PTD.",
  ].join("\n");
}

export function WhatsAppBot({
  selectedRider,
  riders = [],
  backendOnline,
  onSelectRider,
  onRiderUpdated,
  onDataChanged,
  onOpenClaimTab,
}) {
  const [language, setLanguage] = useState("hinglish");
  const [isRainOrNight, setIsRainOrNight] = useState(false);
  const [inputText, setInputText] = useState("");
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const [threadsByRider, setThreadsByRider] = useState({});

  const [downloadingCoi, setDownloadingCoi] = useState(false);
  const [coiNotice, setCoiNotice] = useState(null);
  const [copiedMsgId, setCopiedMsgId] = useState(null);
  const [qrVerificationByMsg, setQrVerificationByMsg] = useState({});

  const threadEndRef = useRef(null);
  const activeRiderId = selectedRider?.id || riders[0]?.id || "";

  const currentMessages = useMemo(() => {
    if (!activeRiderId) return [];
    const existing = threadsByRider[activeRiderId];
    if (existing && existing.length > 0) return existing;
    return [
      {
        id: `welcome-${activeRiderId}`,
        sender: "bot",
        text: buildWelcomeText(selectedRider, language),
        timestamp: formatMsgTime(),
        isWelcome: true,
      },
    ];
  }, [activeRiderId, threadsByRider, selectedRider, language]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [currentMessages.length, sending]);

  useEffect(() => {
    setErrorMsg(null);
    setCoiNotice(null);
  }, [activeRiderId]);

  const appendMessages = useCallback((riderId, newMsgs) => {
    setThreadsByRider((prev) => {
      const base = prev[riderId];
      const seedWelcome =
        base && base.length > 0
          ? base
          : [
              {
                id: `welcome-${riderId}`,
                sender: "bot",
                text: buildWelcomeText(selectedRider, language),
                timestamp: formatMsgTime(),
                isWelcome: true,
              },
            ];
      return {
        ...prev,
        [riderId]: [...seedWelcome, ...newMsgs],
      };
    });
  }, [selectedRider, language]);

  const runBotAction = async ({ action, userLabel, customMessage }) => {
    if (!selectedRider || sending) return;
    setErrorMsg(null);
    const riderId = selectedRider.id;

    const outgoingMsg = {
      id: `usr-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
      sender: "user",
      text: userLabel,
      timestamp: formatMsgTime(),
    };
    appendMessages(riderId, [outgoingMsg]);
    setSending(true);

    try {
      const payload = {
        rider_id: riderId,
        action,
        language,
        is_rain_or_night: isRainOrNight,
        ride_earning: 75,
      };
      if (customMessage) {
        payload.message = customMessage;
      }
      const res = await simulateWhatsApp(payload);

      const resolvedAction = res?.action || action;
      const updatedRider = res?.rider || res?.updated_rider || null;
      if (updatedRider && updatedRider.id) {
        onRiderUpdated?.(updatedRider);
      }
      if (resolvedAction === "start_shift") {
        await Promise.resolve(onDataChanged?.());
      }

      const riderSnapshot = updatedRider || selectedRider;
      const replyText = extractReplyTextFromResponse(res);

      const cardFromResponse =
        res?.nominee_sos_card ||
        res?.nominee_card ||
        res?.card ||
        res?.policy_card ||
        null;
      const nomineeCard =
        resolvedAction === "nominee_card"
          ? cardFromResponse || {
              policy_id: riderSnapshot.id,
              policyholder_name: riderSnapshot.name,
              nominee_name: riderSnapshot.nominee_name,
              nominee_relation: riderSnapshot.nominee_relation,
              active_cover: Number(riderSnapshot.active_cover || 0),
              policy_status: riderSnapshot.policy_status,
              section_39_clause:
                "IRDAI Section 39 Registered Term Life & 100% PTD Nominee",
              verification_sig: computeStaticCoiSig(
                riderSnapshot.id,
                riderSnapshot.active_cover,
                riderSnapshot.policy_status
              ),
            }
          : null;

      const botMsg = {
        id: `bot-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
        sender: "bot",
        action: resolvedAction,
        text: replyText,
        timestamp: formatMsgTime(),
        riderSnapshot,
        transaction: res?.transaction || null,
        risk: res?.risk || null,
        nomineeCard,
        showClaimCta:
          resolvedAction === "claim_help" || Boolean(res?.claim_setu_cta),
      };

      appendMessages(riderId, [botMsg]);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Unable to reach SBI Life WhatsApp Bot service.";
      setErrorMsg(message);
      appendMessages(riderId, [
        {
          id: `err-${Date.now()}`,
          sender: "bot",
          text: `Message delivery paused: ${message}`,
          timestamp: formatMsgTime(),
          isError: true,
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleSendCustomMessage = async (e) => {
    e.preventDefault();
    const trimmed = inputText.trim();
    if (!trimmed || !selectedRider || sending) return;
    setInputText("");
    const detectedAction = classifyTextIntent(trimmed);
    await runBotAction({
      action: detectedAction,
      userLabel: trimmed,
      customMessage: trimmed,
    });
  };

  const handleDownloadCoi = async (riderTarget) => {
    const target = riderTarget || selectedRider;
    if (!target?.id || downloadingCoi) return;
    setDownloadingCoi(true);
    setCoiNotice(null);
    setErrorMsg(null);
    try {
      const info = await downloadRiderCoi(target);
      setCoiNotice(
        info?.mode === "live-pdf"
          ? `Downloaded Official PDF COI (${info.filename})`
          : `Downloaded COI Certificate Card (${info.filename})`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not download Official COI."
      );
    } finally {
      setDownloadingCoi(false);
    }
  };

  const handleCopyShareText = async (msgId, card, riderSnapshot) => {
    const shareText =
      card?.share_text || buildShareTextFallback(card, riderSnapshot);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareText);
      } else {
        const ta = document.createElement("textarea");
        ta.value = shareText;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      setCopiedMsgId(msgId);
      window.setTimeout(() => {
        setCopiedMsgId((curr) => (curr === msgId ? null : curr));
      }, 2000);
    } catch {
      setErrorMsg("Clipboard copy blocked by browser permissions.");
    }
  };

  const handleVerifyQrSeal = async (msgId, riderId, sig) => {
    setQrVerificationByMsg((prev) => ({
      ...prev,
      [msgId]: { loading: true },
    }));
    try {
      const res = await verifyCoiQr(riderId, sig);
      setQrVerificationByMsg((prev) => ({
        ...prev,
        [msgId]: { loading: false, data: res },
      }));
    } catch (err) {
      setQrVerificationByMsg((prev) => ({
        ...prev,
        [msgId]: {
          loading: false,
          error: err instanceof Error ? err.message : "QR verification failed",
        },
      }));
    }
  };

  const handleResetChat = () => {
    if (!activeRiderId) return;
    setThreadsByRider((prev) => {
      const next = { ...prev };
      delete next[activeRiderId];
      return next;
    });
    setErrorMsg(null);
    setCoiNotice(null);
  };

  const isSettled =
    String(selectedRider?.policy_status || "").toUpperCase() === "CLAIM_SETTLED";

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* LEFT / MAIN: WHATSAPP BUSINESS SIMULATOR */}
      <div className="lg:col-span-8">
        <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xl shadow-slate-900/10">
          {/* VERIFIED WHATSAPP BUSINESS HEADER */}
          <div className="bg-gradient-to-r from-[#075E54] via-[#0B534A] to-[#0F1E46] px-4 py-3.5 text-white sm:px-5">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div className="flex items-center gap-3">
                <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-400/20 ring-1 ring-emerald-300/40">
                  <ShieldCheck className="h-6 w-6 text-emerald-300" />
                  <span
                    className="absolute -bottom-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#25D366] text-[#075E54] ring-2 ring-[#075E54]"
                    title="Verified WhatsApp Business Account"
                  >
                    <Check className="h-2.5 w-2.5 stroke-[3]" />
                  </span>
                </div>

                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-extrabold tracking-tight sm:text-base">
                      SBI Life Sachet Kavach Official Bot
                    </h2>
                    <Badge className="border-emerald-300/50 bg-[#25D366]/20 px-2 py-0.5 text-[10px] font-bold text-emerald-100">
                      <BadgeCheck className="h-3 w-3 text-[#25D366]" />
                      Verified Official
                    </Badge>
                  </div>
                  <p className="mt-0.5 text-[11px] text-emerald-100/85">
                    Zero-App-Fatigue WhatsApp Rail • Term Life Death &amp; 100% PTD Only
                  </p>
                </div>
              </div>

              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleResetChat}
                className="h-8 self-start border-white/25 bg-white/10 text-xs text-white hover:bg-white/20 md:self-auto"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Chat
              </Button>
            </div>

            {/* CONTROL BAR: RIDER SWITCHER + LANGUAGE + RAIN/NIGHT HAZARD TOGGLE */}
            <div className="mt-3 grid grid-cols-1 gap-2 border-t border-white/15 pt-3 sm:grid-cols-3">
              <div className="flex items-center gap-2 rounded-xl border border-white/20 bg-black/20 px-2.5 py-1.5">
                <UserCheck className="h-4 w-4 shrink-0 text-emerald-300" />
                <div className="min-w-0 flex-1">
                  <label
                    htmlFor="wa-rider-select"
                    className="block text-[9px] font-bold uppercase tracking-wider text-emerald-200/80"
                  >
                    Gig Rider
                  </label>
                  <select
                    id="wa-rider-select"
                    value={activeRiderId}
                    onChange={(e) => onSelectRider?.(e.target.value)}
                    disabled={riders.length === 0 || sending}
                    className="w-full truncate bg-transparent text-xs font-semibold text-white focus:outline-none"
                  >
                    {riders.length === 0 ? (
                      <option value="" className="text-slate-900">
                        No riders
                      </option>
                    ) : (
                      riders.map((r) => (
                        <option key={r.id} value={r.id} className="text-slate-900">
                          {r.name} ({r.id})
                        </option>
                      ))
                    )}
                  </select>
                </div>
              </div>

              <div className="flex items-center gap-2 rounded-xl border border-white/20 bg-black/20 px-2.5 py-1.5">
                <Languages className="h-4 w-4 shrink-0 text-emerald-300" />
                <div className="min-w-0 flex-1">
                  <label
                    htmlFor="wa-language-select"
                    className="block text-[9px] font-bold uppercase tracking-wider text-emerald-200/80"
                  >
                    Bot Language
                  </label>
                  <select
                    id="wa-language-select"
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                    disabled={sending}
                    className="w-full bg-transparent text-xs font-semibold text-white focus:outline-none"
                  >
                    {WHATSAPP_LANGUAGES.map((langOpt) => (
                      <option
                        key={langOpt.code}
                        value={langOpt.code}
                        className="text-slate-900"
                      >
                        {langOpt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div
                className={cn(
                  "flex items-center justify-between gap-2 rounded-xl border px-3 py-1.5 transition-colors",
                  isRainOrNight
                    ? "border-amber-300/60 bg-amber-500/20"
                    : "border-white/20 bg-black/20"
                )}
              >
                <div className="flex items-center gap-2">
                  {isRainOrNight ? (
                    <CloudRain className="h-4 w-4 shrink-0 text-amber-300" />
                  ) : (
                    <Moon className="h-4 w-4 shrink-0 text-emerald-200" />
                  )}
                  <div>
                    <p className="text-[11px] font-bold leading-tight text-white">
                      Rain / Night 2X
                    </p>
                    <p className="text-[10px] text-emerald-100/80">
                      {isRainOrNight
                        ? `₹${COVER_TIERS.highRiskPremium} → ₹6L Boost`
                        : `₹${COVER_TIERS.normalPremium} → ₹3L Normal`}
                    </p>
                  </div>
                </div>
                <Switch
                  checked={isRainOrNight}
                  onCheckedChange={setIsRainOrNight}
                  disabled={isSettled}
                  variant="amber"
                  aria-label="Toggle Rain or Night shift hazard simulation"
                />
              </div>
            </div>
          </div>

          {/* CHAT CANVAS */}
          <div
            className="thin-scrollbar h-[440px] space-y-3 overflow-y-auto px-4 py-4 sm:px-6"
            style={{
              backgroundColor: "#EFEAE2",
              backgroundImage:
                "radial-gradient(rgba(15, 30, 70, 0.06) 1px, transparent 1px)",
              backgroundSize: "18px 18px",
            }}
          >
            <div className="mx-auto w-fit rounded-full bg-white/90 px-3 py-1 text-[10px] font-semibold text-slate-600 shadow-sm">
              End-to-End Encrypted • SBI Life Sachet Kavach Sandbox
            </div>

            {currentMessages.map((msg) => {
              const isUser = msg.sender === "user";
              const qrVerifyState = qrVerificationByMsg[msg.id];
              return (
                <div
                  key={msg.id}
                  className={cn(
                    "animate-fade-slide-up flex flex-col",
                    isUser ? "items-end" : "items-start"
                  )}
                >
                  <div
                    className={cn(
                      "max-w-[92%] rounded-2xl px-3.5 py-2.5 text-xs shadow-sm sm:max-w-[82%]",
                      isUser
                        ? "rounded-tr-sm bg-[#D9FDD3] text-slate-900"
                        : msg.isError
                          ? "rounded-tl-sm border border-red-200 bg-red-50 text-red-900"
                          : "rounded-tl-sm border border-slate-200/80 bg-white text-slate-800"
                    )}
                  >
                    {!isUser && (
                      <div className="mb-1 flex items-center gap-1.5 text-[10px] font-bold text-[#075E54]">
                        <ShieldCheck className="h-3 w-3 text-[#059669]" />
                        <span>SBI Life Sachet Kavach</span>
                      </div>
                    )}

                    <p className="whitespace-pre-line leading-relaxed">{msg.text}</p>

                    {/* SHIFT RISK CONFIRMATION CHIP */}
                    {msg.transaction && (
                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50/80 p-2 text-[11px]">
                        <Badge
                          variant={
                            String(msg.transaction.risk_level || "")
                              .toUpperCase()
                              .includes("HIGH")
                              ? "amber"
                              : "emerald"
                          }
                          className="text-[10px]"
                        >
                          {msg.transaction.risk_level}
                        </Badge>
                        <span className="font-semibold text-slate-700">
                          +{formatINR(msg.transaction.ride_earning)} • -
                          {formatINR(msg.transaction.premium_deducted)} Fee
                        </span>
                        <span className="ml-auto font-extrabold text-[#059669]">
                          Cover: {formatINR(msg.transaction.cover_granted)}
                        </span>
                      </div>
                    )}

                    {/* SHAREABLE NOMINEE SECTION-39 POLICY CARD */}
                    {msg.nomineeCard && (
                      <div className="mt-3 overflow-hidden rounded-2xl border border-indigo-200 bg-gradient-to-br from-[#0F1E46] via-[#172B63] to-[#0F1E46] p-3.5 text-white shadow-md">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <p className="text-[9px] font-bold uppercase tracking-wider text-emerald-300">
                              IRDAI Section-39 Nominee SOS Card
                            </p>
                            <h4 className="mt-0.5 text-sm font-extrabold">
                              {msg.nomineeCard.policyholder_name ||
                                selectedRider?.name}
                            </h4>
                            <p className="font-mono text-[10px] text-indigo-200">
                              {msg.nomineeCard.policy_id || selectedRider?.id} •{" "}
                              {msg.nomineeCard.policy_status ||
                                selectedRider?.policy_status}
                            </p>
                          </div>

                          <div className="shrink-0">
                            <QrMatrixSeal
                              value={`${msg.nomineeCard.policy_id}|${msg.nomineeCard.verification_sig}`}
                              size={68}
                            />
                          </div>
                        </div>

                        <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-white/10 p-2.5 text-[11px]">
                          <div>
                            <span className="block text-[9px] uppercase text-indigo-200">
                              Registered Nominee
                            </span>
                            <span className="font-bold text-white">
                              {msg.nomineeCard.nominee_name} (
                              {msg.nomineeCard.nominee_relation})
                            </span>
                          </div>
                          <div>
                            <span className="block text-[9px] uppercase text-indigo-200">
                              Term Life &amp; 100% PTD
                            </span>
                            <span className="font-extrabold text-emerald-300">
                              {formatINR(msg.nomineeCard.active_cover)}
                            </span>
                          </div>
                        </div>

                        {msg.nomineeCard.verification_sig && (
                          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[10px] text-indigo-200">
                            <span className="font-mono">
                              QR Seal: {msg.nomineeCard.verification_sig}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                void handleVerifyQrSeal(
                                  msg.id,
                                  msg.nomineeCard.policy_id || selectedRider?.id,
                                  msg.nomineeCard.verification_sig
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-md bg-white/15 px-2 py-0.5 font-semibold text-emerald-200 hover:bg-white/25"
                            >
                              <QrCode className="h-3 w-3" />
                              {qrVerifyState?.loading
                                ? "Checking..."
                                : "Verify QR Seal"}
                            </button>
                          </div>
                        )}

                        {qrVerifyState?.data && (
                          <div
                            className={cn(
                              "mt-2 rounded-lg px-2.5 py-1.5 text-[10px] font-medium",
                              qrVerifyState.data.valid
                                ? "bg-emerald-500/20 text-emerald-100"
                                : "bg-amber-500/20 text-amber-100"
                            )}
                          >
                            {qrVerifyState.data.valid ? "✓ " : "⚠ "}
                            {qrVerifyState.data.message}
                          </div>
                        )}

                        <div className="mt-3 flex flex-wrap gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="emerald"
                            disabled={downloadingCoi}
                            onClick={() => void handleDownloadCoi(msg.riderSnapshot)}
                            className="h-8 flex-1 text-[11px]"
                          >
                            {downloadingCoi ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Download className="h-3.5 w-3.5" />
                            )}
                            Download Official COI
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              void handleCopyShareText(
                                msg.id,
                                msg.nomineeCard,
                                msg.riderSnapshot
                              )
                            }
                            className="h-8 flex-1 border-white/25 bg-white/10 text-[11px] text-white hover:bg-white/20"
                          >
                            {copiedMsgId === msg.id ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-300" />
                                Copied!
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" />
                                Copy WhatsApp Share Text
                              </>
                            )}
                          </Button>
                        </div>
                      </div>
                    )}

                    {/* CLAIM SETU JUMP BUTTON */}
                    {msg.showClaimCta && (
                      <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-indigo-100 bg-indigo-50/70 p-2.5">
                        <div className="min-w-0 flex-1 text-[11px] text-[#0F1E46]">
                          <p className="font-bold">
                            Death &amp; 100% PTD Claim Setu Portal
                          </p>
                          <p className="text-[10px] text-slate-600">
                            Upload certificate + Sec-39 KYC for instant IMPS/UPI payout
                          </p>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="primary"
                          onClick={() => onOpenClaimTab?.()}
                          className="h-8 shrink-0 text-[11px]"
                        >
                          <HeartHandshake className="h-3.5 w-3.5 text-emerald-300" />
                          Open Claim Setu
                        </Button>
                      </div>
                    )}

                    <div className="mt-1 flex items-center justify-end gap-1 text-[10px] text-slate-400">
                      <span>{msg.timestamp}</span>
                      {isUser && <CheckCheck className="h-3.5 w-3.5 text-sky-500" />}
                    </div>
                  </div>
                </div>
              );
            })}

            {sending && (
              <div className="flex items-start">
                <div className="inline-flex items-center gap-2 rounded-2xl rounded-tl-sm border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-500 shadow-sm">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#075E54]" />
                  <span>SBI Life Bot is replying...</span>
                </div>
              </div>
            )}

            <div ref={threadEndRef} />
          </div>

          {/* ONE-TAP REPLY PILLS + MESSAGE INPUT */}
          <div className="border-t border-slate-200 bg-[#F0F2F5] px-4 py-3 sm:px-5 space-y-2.5">
            <div className="flex flex-wrap gap-1.5">
              {QUICK_REPLY_PILLS.map((pill) => (
                <button
                  key={pill.action}
                  type="button"
                  disabled={!selectedRider || sending || !backendOnline}
                  onClick={() =>
                    void runBotAction({
                      action: pill.action,
                      userLabel: pill.label,
                    })
                  }
                  title={pill.hint}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold shadow-sm transition-all disabled:cursor-not-allowed disabled:opacity-50",
                    pill.action === "start_shift" && isRainOrNight
                      ? "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                      : "border-emerald-300 bg-white text-[#075E54] hover:border-[#059669] hover:bg-emerald-50"
                  )}
                >
                  {pill.action === "start_shift" ? (
                    <Zap className="h-3.5 w-3.5 text-amber-600" />
                  ) : pill.action === "nominee_card" ? (
                    <QrCode className="h-3.5 w-3.5 text-[#1E3A8A]" />
                  ) : pill.action === "claim_help" ? (
                    <HeartHandshake className="h-3.5 w-3.5 text-rose-600" />
                  ) : (
                    <ShieldCheck className="h-3.5 w-3.5 text-[#059669]" />
                  )}
                  <span>{pill.label}</span>
                </button>
              ))}
            </div>

            {coiNotice && (
              <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-semibold text-emerald-800">
                <span>{coiNotice}</span>
              </div>
            )}

            {errorMsg && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-[11px] text-red-700">
                {errorMsg}
              </div>
            )}

            <form
              onSubmit={handleSendCustomMessage}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                disabled={!selectedRider || sending || !backendOnline}
                placeholder="Type in Hindi, Hinglish, Marathi, Tamil, or English (e.g. 'shift start' or 'nominee card')..."
                aria-label="WhatsApp message input"
                className="h-10 flex-1 rounded-full border border-slate-300 bg-white px-4 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#075E54] focus:outline-none focus:ring-2 focus:ring-[#075E54]/20 disabled:opacity-60"
              />
              <Button
                type="submit"
                size="icon"
                disabled={
                  !inputText.trim() || !selectedRider || sending || !backendOnline
                }
                aria-label="Send WhatsApp message"
                className="h-10 w-10 shrink-0 rounded-full bg-[#075E54] text-white hover:bg-[#054D44]"
              >
                {sending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
              </Button>
            </form>
          </div>
        </div>
      </div>

      {/* RIGHT SIDEBAR: LIVE POLICY STATE & ZERO-APP-FATIGUE ARCHITECTURE */}
      <div className="space-y-5 lg:col-span-4">
        <Card className="border-emerald-200/80 bg-gradient-to-br from-white via-slate-50 to-emerald-50/40">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#075E54] text-white">
                  <MessageCircle className="h-4 w-4 text-[#25D366]" />
                </div>
                <div>
                  <CardTitle className="text-sm">Live Rider Policy Card</CardTitle>
                  <CardDescription>
                    Updates in real time from WhatsApp shift deductions
                  </CardDescription>
                </div>
              </div>
              {selectedRider && (
                <Badge
                  variant={isSettled ? "amber" : "emerald"}
                  className="font-mono text-[10px]"
                >
                  {selectedRider.policy_status}
                </Badge>
              )}
            </div>
          </CardHeader>

          <CardContent className="space-y-3 pt-2">
            {selectedRider ? (
              <>
                <div className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <div>
                      <p className="text-[10px] font-semibold uppercase text-slate-400">
                        Policyholder
                      </p>
                      <p className="font-bold text-[#0F1E46]">
                        {selectedRider.name} ({selectedRider.age} yrs)
                      </p>
                    </div>
                    <Badge variant="outline" className="font-mono text-[10px]">
                      {selectedRider.id}
                    </Badge>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <p className="text-[10px] font-semibold uppercase text-slate-400">
                        Active Term &amp; PTD
                      </p>
                      <p className="text-base font-extrabold text-[#059669]">
                        {formatINR(selectedRider.active_cover)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold uppercase text-slate-400">
                        Sec-39 Nominee
                      </p>
                      <p className="font-bold text-slate-800">
                        {selectedRider.nominee_name}
                      </p>
                      <p className="text-[10px] text-slate-500">
                        {selectedRider.nominee_relation}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold uppercase text-slate-400">
                        Insured Shifts
                      </p>
                      <p className="font-mono font-bold text-slate-800">
                        {selectedRider.rides_completed} rides
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold uppercase text-slate-400">
                        Total Micro-Premium
                      </p>
                      <p className="font-mono font-bold text-slate-800">
                        {formatINR(selectedRider.total_premium_paid)}
                      </p>
                    </div>
                  </div>
                </div>

                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  disabled={downloadingCoi}
                  onClick={() => void handleDownloadCoi(selectedRider)}
                  className="w-full"
                >
                  {downloadingCoi ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5 text-emerald-300" />
                  )}
                  Download Official COI
                </Button>
              </>
            ) : (
              <p className="rounded-xl border border-dashed border-slate-300 bg-white p-4 text-center text-xs text-slate-500">
                Select or voice-onboard a rider to activate the WhatsApp Bot simulator.
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm">
              <Sparkles className="h-4 w-4 text-[#1E3A8A]" />
              Why WhatsApp Bot Wins Bharat
            </CardTitle>
            <CardDescription>
              Zero-CAC vernacular distribution inside India&rsquo;s daily chat rail
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs text-slate-600">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
              <p className="font-bold text-[#0F1E46]">1. Zero App Fatigue</p>
              <p className="mt-0.5 text-[11px]">
                Riders check Term Life &amp; 100% PTD cover, trigger shifts, and receive
                COI cards directly on WhatsApp in 5 languages.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
              <p className="font-bold text-[#0F1E46]">
                2. Section-39 Family Awareness
              </p>
              <p className="mt-0.5 text-[11px]">
                One-tap Nominee SOS Card forwarding ensures families always hold the
                Policy ID, QR seal, and Claim Setu instructions.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
              <p className="font-bold text-[#0F1E46]">
                3. Strictly Term Life + 100% PTD
              </p>
              <p className="mt-0.5 text-[11px]">
                100% focused on Term Life Mortality (Death) &amp; 100% Permanent Total
                Disability payouts via NPCI IMPS/UPI.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
