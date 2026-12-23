"use client";

import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { Mic, Square } from "lucide-react";

/** The browser's speech recognition (Chrome, Edge, Safari), typed for what is used here. */
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((event: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
};
type RecognitionClass = new () => Recognition;

function recognitionClass(): RecognitionClass | null {
  if (typeof window === "undefined") return null;
  const scope = window as unknown as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null;
}

const MIC_ERRORS: Record<string, string> = {
  "not-allowed": "Le micro est bloqué : autorisez-le pour ce site dans le navigateur (icône à gauche de l’adresse).",
  "service-not-allowed": "La dictée n’est pas autorisée dans ce navigateur.",
  "audio-capture": "Aucun micro détecté.",
  // Chromium browsers other than Chrome (Brave, Opera, editors' built-in browsers…) or a blocker cut the speech service off.
  network: "La dictée de ce navigateur ne répond pas. Ouvrez l’application dans Chrome ou Edge, ou utilisez la dictée de Windows : cliquez dans le champ puis appuyez sur Windows + H.",
};

/**
 * Dictation into a text field, with the browser's own speech recognition (free, nothing to
 * install; Chrome, Edge and Safari). What is said is added at the end of the text.
 */
export function useDictation(setText: Dispatch<SetStateAction<string>>) {
  const [supported] = useState(() => recognitionClass() !== null);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState("");
  const recognition = useRef<Recognition | null>(null);

  // Stops the micro when the field goes away.
  useEffect(() => () => recognition.current?.stop(), []);

  function stop() {
    recognition.current?.stop();
  }

  function toggle() {
    if (listening) return stop();
    const Speech = recognitionClass();
    if (!Speech) return;
    const engine = new Speech();
    engine.lang = "fr-FR";
    engine.continuous = true;
    engine.interimResults = true;
    engine.onresult = (event) => {
      let spoken = "";
      let pending = "";
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        if (result.isFinal) spoken += result[0].transcript;
        else pending += result[0].transcript;
      }
      if (spoken.trim()) setText((current) => `${current}${current && !/\s$/.test(current) ? " " : ""}${spoken.trim()}`);
      setInterim(pending);
    };
    engine.onerror = (event) => {
      if (event.error !== "no-speech" && event.error !== "aborted") setError(MIC_ERRORS[event.error] ?? "La dictée s’est arrêtée. Réessayez.");
    };
    engine.onend = () => {
      setListening(false);
      setInterim("");
    };
    recognition.current = engine;
    setError("");
    setListening(true);
    engine.start();
  }

  /** The text with what is being said, to show in the field while listening. */
  const shown = (text: string) => (listening && interim ? `${text}${text ? " " : ""}${interim}` : text);

  return { supported, listening, error, toggle, stop, shown };
}

export type Dictation = ReturnType<typeof useDictation>;

export function DictateButton({ dictation, disabled, className = "" }: { dictation: Dictation; disabled?: boolean; className?: string }) {
  if (!dictation.supported) return null;
  return (
    <button
      type="button"
      onClick={dictation.toggle}
      disabled={disabled}
      aria-pressed={dictation.listening}
      className={`inline-flex h-9 items-center gap-1.5 px-3 text-sm font-semibold disabled:opacity-50 ${
        dictation.listening ? "bg-[#d6336c] text-white hover:bg-[#bf2a5e]" : "border border-[#cfd5dd] bg-white text-[#172033] hover:bg-[#f5f7f9]"
      } ${className}`}
    >
      {dictation.listening ? <Square size={14} fill="currentColor" /> : <Mic size={15} />}
      {dictation.listening ? "Arrêter" : "Dicter"}
    </button>
  );
}

/** "Listening…" or the micro's error, under the field. */
export function DictationStatus({ dictation }: { dictation: Dictation }) {
  if (dictation.listening)
    return (
      <p className="mt-1.5 flex items-center gap-2 text-xs font-semibold normal-case text-[#d6336c]">
        <span className="size-2 animate-pulse rounded-full bg-[#d6336c]" aria-hidden />
        Je vous écoute… cliquez sur Arrêter quand vous avez fini.
      </p>
    );
  if (dictation.error) return <p className="mt-1.5 text-sm font-normal normal-case text-[#a82c35]">{dictation.error}</p>;
  return null;
}

/** The field's border while listening. */
export const LISTENING_FIELD = "border-[#d6336c] bg-[#fff8fa]";
