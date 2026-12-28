import { useEffect, useRef, useState } from "react";
import { Loader2, Square, Volume2 } from "lucide-react";
import { supabase } from "../lib/supabase";

type VoiceOption = "Gabrielle" | "Lea";

const audioCache = new Map<string, string>();
let activeStop: (() => void) | null = null;

export function FrenchAudioButton({
  text,
  en,
  label,
}: {
  text: string;
  en: boolean;
  label?: string;
}) {
  const [voice, setVoice] = useState<VoiceOption>("Gabrielle");
  const [state, setState] = useState<"idle" | "loading" | "playing">("idle");
  const [error, setError] = useState("");
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const stop = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setState("idle");
  };

  useEffect(() => () => stop(), []);

  const speakBrowserFallback = (cleanText: string, selected: VoiceOption) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setError(en ? "Audio unavailable." : "Audio indisponible.");
      setState("idle");
      return;
    }
    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.lang = selected === "Gabrielle" ? "fr-CA" : "fr-FR";
    utterance.rate = 0.96;
    utterance.onend = () => setState("idle");
    utterance.onerror = () => setState("idle");
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
    setState("playing");
  };

  const playUrl = (url: string) => {
    const audio = new Audio(url);
    audioRef.current = audio;
    audio.onended = () => setState("idle");
    audio.onerror = () => {
      setError(en ? "Playback failed." : "Lecture impossible.");
      setState("idle");
    };
    setState("playing");
    void audio.play().catch(() => {
      setError(en ? "Playback blocked." : "Lecture bloquée.");
      setState("idle");
    });
  };

  const handleToggle = async () => {
    setError("");
    if (state === "playing" || state === "loading") {
      stop();
      if (activeStop === stop) activeStop = null;
      return;
    }
    const cleanText = text.trim();
    if (!cleanText) return;

    activeStop?.();
    activeStop = stop;

    const cacheKey = `${voice}:${cleanText}`;
    const cached = audioCache.get(cacheKey);
    if (cached) {
      playUrl(cached);
      return;
    }

    setState("loading");
    try {
      const token = (await supabase?.auth.getSession())?.data.session?.access_token;
      const res = await fetch("/api/polly", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ text: cleanText.slice(0, 2500), voice }),
        signal: AbortSignal.timeout(15_000),
      });
      if (res.status === 503) {
        // AWS Polly env vars not set yet — fall back smoothly to browser French voice.
        speakBrowserFallback(cleanText, voice);
        return;
      }
      if (!res.ok) {
        speakBrowserFallback(cleanText, voice);
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      if (audioCache.size > 24) {
        const oldest = audioCache.keys().next().value;
        if (oldest) {
          URL.revokeObjectURL(audioCache.get(oldest)!);
          audioCache.delete(oldest);
        }
      }
      audioCache.set(cacheKey, url);
      playUrl(url);
    } catch {
      speakBrowserFallback(cleanText, voice);
    }
  };

  if (!text.trim()) return null;

  return (
    <span className="french-audio-controls">
      <button
        type="button"
        className="text-button french-audio-btn"
        onClick={() => void handleToggle()}
        aria-pressed={state === "playing"}
        title={
          voice === "Gabrielle"
            ? en ? "Listen in Canadian French (Polly Gabrielle)" : "Écouter en français canadien (Gabrielle)"
            : en ? "Listen in France French (Polly Léa)" : "Écouter en français de France (Léa)"
        }
      >
        {state === "loading" ? (
          <Loader2 size={14} className="spin" aria-hidden="true" />
        ) : state === "playing" ? (
          <Square size={13} aria-hidden="true" />
        ) : (
          <Volume2 size={14} aria-hidden="true" />
        )}
        <span>
          {state === "loading"
            ? en ? "Loading…" : "Chargement…"
            : state === "playing"
              ? en ? "Stop" : "Arrêter"
              : label || (en ? "Listen" : "Écouter")}
        </span>
      </button>
      <button
        type="button"
        className="french-voice-toggle"
        disabled={state === "loading"}
        onClick={() => {
          if (state === "playing") stop();
          setVoice((v) => (v === "Gabrielle" ? "Lea" : "Gabrielle"));
        }}
        title={en ? "Switch accent (Canadian / France French)" : "Changer d’accent (CA / FR)"}
      >
        {voice === "Gabrielle" ? "fr-CA" : "fr-FR"}
      </button>
      {error && <small className="muted">{error}</small>}
    </span>
  );
}
