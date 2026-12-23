"use client";

import { useState } from "react";
import { CircleAlert, Hash, LoaderCircle, WandSparkles } from "lucide-react";
import { AiSwitch, useAiProvider } from "./ai-switch";
import { DictateButton, DictationStatus, LISTENING_FIELD, useDictation } from "./dictation";

/**
 * What the caption should say, typed or dictated, then written by the AI in the account's
 * voice (for a story: the text to put on it).
 */
export function CaptionWriter({ story = false, onWrite }: { story?: boolean; onWrite: (instruction: string, onlyHashtags?: boolean) => Promise<void> }) {
  const [text, setText] = useState("");
  const [writing, setWriting] = useState<"" | "caption" | "hashtags">("");
  const [error, setError] = useState("");
  const dictation = useDictation(setText);
  const ai = useAiProvider();
  const example = story
    ? "« sondage pour savoir s’ils préfèrent le logo bleu ou le vert, ton complice »"
    : "« on était au salon de l’habitat ce week-end, on a présenté les nouvelles cartes de visite, ton détendu, termine en invitant à passer nous voir »";

  async function write(onlyHashtags = false) {
    dictation.stop();
    setWriting(onlyHashtags ? "hashtags" : "caption");
    setError("");
    try {
      await onWrite(onlyHashtags ? "" : text.trim(), onlyHashtags);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "La légende n’a pas pu être écrite.");
    } finally {
      setWriting("");
    }
  }

  return (
    <div>
      <label htmlFor="caption-instruction" className="sr-only">
        {story ? "Que doit dire la story ?" : "Que doit dire la légende ?"}
      </label>
      <textarea
        id="caption-instruction"
        value={dictation.shown(text)}
        onChange={(event) => setText(event.target.value)}
        readOnly={dictation.listening}
        rows={4}
        maxLength={3000}
        placeholder={dictation.supported ? `Écrivez ou cliquez sur Dicter et parlez. Ex. : ${example}` : `Ex. : ${example}`}
        className={`w-full resize-y rounded-[6px] border px-3 py-2.5 text-sm outline-none placeholder:text-[#9aa3b2] focus:border-[#238bd0] ${dictation.listening ? LISTENING_FIELD : "border-[#cfd5dd] bg-white"}`}
      />
      <DictationStatus dictation={dictation} />
      {error && (
        <p className="mt-2 flex gap-2 text-sm text-[#a82c35]">
          <CircleAlert size={15} className="mt-0.5 shrink-0" />
          {error}
        </p>
      )}
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <DictateButton dictation={dictation} disabled={Boolean(writing)} />
        <AiSwitch ai={ai} disabled={Boolean(writing)} />
        <button
          type="button"
          onClick={() => void write()}
          disabled={Boolean(writing) || !text.trim()}
          className="inline-flex h-9 items-center gap-1.5 bg-[#172033] px-3.5 text-sm font-semibold text-white hover:bg-[#273550] disabled:opacity-50"
        >
          {writing === "caption" ? <LoaderCircle size={15} className="animate-spin" /> : <WandSparkles size={15} />}
          {writing === "caption" ? "Écriture…" : story ? "Écrire le texte de la story" : "Écrire la légende et les hashtags"}
        </button>
        {!story && (
          <button
            type="button"
            onClick={() => void write(true)}
            disabled={Boolean(writing) || dictation.listening}
            title="Garde la légende, propose d’autres hashtags"
            className="inline-flex h-9 items-center gap-1.5 border border-[#cfd5dd] bg-white px-3 text-sm font-semibold text-[#172033] hover:bg-[#f5f7f9] disabled:opacity-50"
          >
            {writing === "hashtags" ? <LoaderCircle size={15} className="animate-spin" /> : <Hash size={15} />}
            {writing === "hashtags" ? "Recherche…" : "Nouveaux hashtags"}
          </button>
        )}
      </div>
    </div>
  );
}
