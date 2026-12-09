import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Mic, MicOff, Sparkles, UserPlus, Volume2 } from "lucide-react";
import { onboardVoice } from "@/lib/api";
import { VOICE_LANGUAGES, VOICE_SAMPLE_PHRASES } from "@/lib/constants";
import { cn, formatINR } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export function VoiceOnboard({
  backendOnline,
  onRiderCreated,
  onSelectRider,
  onDataChanged,
}) {
  const [voiceLang, setVoiceLang] = useState("hi-IN");
  const [transcript, setTranscript] = useState(VOICE_SAMPLE_PHRASES[0].transcript);
  const [isListening, setIsListening] = useState(false);
  const [speechError, setSpeechError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  const recognitionRef = useRef(null);

  const speechSupported = useMemo(() => {
    if (typeof window === "undefined") return false;
    return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
  }, []);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore speech cleanup errors
      }
    };
  }, []);

  const speakHindiConfirmation = useCallback((text) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = "hi-IN";
      utterance.rate = 0.96;
      const voices = window.speechSynthesis.getVoices();
      const hiVoice = voices.find((v) => v.lang.toLowerCase().startsWith("hi"));
      if (hiVoice) utterance.voice = hiVoice;
      window.speechSynthesis.speak(utterance);
    } catch {
      // Ignore synthesis errors in headless environments
    }
  }, []);

  const handleToggleMic = () => {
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
        "Browser Web Speech microphone unavailable. Edit the transcript or click a sample phrase below."
      );
      return;
    }

    try {
      const recognition = new RecognitionCtor();
      recognition.lang = voiceLang;
      recognition.continuous = false;
      recognition.interimResults = true;

      recognition.onresult = (event) => {
        const combined = Array.from(event.results)
          .map((item) => item[0]?.transcript || "")
          .join(" ")
          .trim();
        if (combined) setTranscript(combined);
      };

      recognition.onerror = (event) => {
        setSpeechError(
          `Microphone error (${event.error}). You can still edit or click a sample phrase.`
        );
        setIsListening(false);
      };

      recognition.onend = () => setIsListening(false);

      recognitionRef.current = recognition;
      recognition.start();
      setIsListening(true);
    } catch (err) {
      setSpeechError(err instanceof Error ? err.message : "Could not start microphone");
      setIsListening(false);
    }
  };

  const handleVoiceOnboard = async () => {
    setError(null);
    if (!transcript.trim()) {
      setError("Please speak or enter a voice onboarding phrase first.");
      return;
    }
    setLoading(true);
    try {
      const res = await onboardVoice({
        transcript: transcript.trim(),
        language: voiceLang,
      });
      setResult(res);
      onRiderCreated(res.rider);
      onSelectRider(res.rider.id);
      onDataChanged();

      if (res.confirmation_text_hi) {
        speakHindiConfirmation(res.confirmation_text_hi);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Voice onboarding failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-2xl border border-indigo-200/80 bg-white p-3.5 shadow-sm space-y-3">
      <div className="flex items-center gap-2">
        <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#1E3A8A] text-white">
          <UserPlus className="h-3.5 w-3.5" />
        </div>
        <div>
          <h3 className="text-xs font-bold text-[#0F1E46]">
            30-Sec Vernacular Voice Onboarding
          </h3>
          <p className="text-[10px] text-slate-500">
            Speak Name, Age &amp; Nominee in Hindi, Hinglish, Tamil, or English
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <select
          value={voiceLang}
          onChange={(e) => setVoiceLang(e.target.value)}
          aria-label="Voice Onboarding Language"
          className="h-9 flex-1 rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 focus:border-[#1E3A8A] focus:outline-none"
        >
          {VOICE_LANGUAGES.map((lang) => (
            <option key={lang.code} value={lang.code}>
              {lang.label}
            </option>
          ))}
        </select>

        <Button
          type="button"
          size="sm"
          variant={isListening ? "danger" : "primary"}
          onClick={handleToggleMic}
          className={cn("h-9 shrink-0 px-3", isListening && "animate-pulse")}
        >
          {isListening ? (
            <>
              <MicOff className="h-3.5 w-3.5" />
              Stop
            </>
          ) : (
            <>
              <Mic className="h-3.5 w-3.5" />
              {speechSupported ? "Speak" : "Mic"}
            </>
          )}
        </Button>
      </div>

      <div>
        <label
          htmlFor="voice-transcript-box"
          className="mb-1 block text-[11px] font-semibold text-slate-600"
        >
          Voice Transcript
        </label>
        <textarea
          id="voice-transcript-box"
          rows={2}
          value={transcript}
          onChange={(e) => setTranscript(e.target.value)}
          placeholder="Mera naam Rohan Verma hai, umar 25 saal, aur meri mother Rekha Verma ko nominee banana hai."
          className="w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3 py-2 text-xs text-slate-900 focus:border-[#1E3A8A] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/15"
        />
      </div>

      <div>
        <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
          1-Click Sample Voice Phrases
        </p>
        <div className="flex flex-wrap gap-1.5">
          {VOICE_SAMPLE_PHRASES.map((sample) => (
            <button
              key={sample.id}
              type="button"
              onClick={() => {
                setVoiceLang(sample.language);
                setTranscript(sample.transcript);
                setSpeechError(null);
              }}
              className="rounded-full border border-indigo-200 bg-indigo-50/70 px-2.5 py-1 text-[10px] font-semibold text-[#1E3A8A] hover:bg-indigo-100 transition-colors"
            >
              {sample.label}
            </button>
          ))}
        </div>
      </div>

      <Button
        type="button"
        variant="primary"
        size="md"
        className="w-full"
        disabled={loading || !backendOnline}
        onClick={handleVoiceOnboard}
      >
        {loading ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Extracting JSON &amp; Issuing Sachet Kavach...
          </>
        ) : (
          <>
            <Sparkles className="h-4 w-4 text-emerald-300" />
            Issue Instant Micro-Policy
          </>
        )}
      </Button>

      {speechError && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-[11px] text-amber-800">
          {speechError}
        </p>
      )}

      {error && (
        <p className="rounded-lg border border-red-200 bg-red-50 p-2 text-[11px] text-red-700">
          {error}
        </p>
      )}

      {result?.rider && (
        <div className="animate-fade-slide-up rounded-xl border border-emerald-200 bg-emerald-50/80 p-3 text-xs space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-emerald-900">
              Policy Issued ({formatINR(result.rider.active_cover)} Cover)
            </span>
            <Badge variant="emerald" className="font-mono text-[10px]">
              {result.rider.id}
            </Badge>
          </div>
          <pre className="overflow-x-auto rounded-lg bg-[#0F1E46] p-2 font-mono text-[10px] text-emerald-200">
            {JSON.stringify(
              {
                id: result.rider.id,
                name: result.rider.name,
                age: result.rider.age,
                nominee_name: result.rider.nominee_name,
                nominee_relation: result.rider.nominee_relation,
                active_cover: result.rider.active_cover,
                ai_engine: result.ai_engine,
              },
              null,
              2
            )}
          </pre>
          {result.confirmation_text_hi && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 w-full border-emerald-300 bg-white text-[11px] text-emerald-800 hover:bg-emerald-100"
              onClick={() => speakHindiConfirmation(result.confirmation_text_hi)}
            >
              <Volume2 className="h-3.5 w-3.5" />
              Replay Hindi Voice Confirmation
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
