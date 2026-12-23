"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { apiFetch } from "./api-fetch";
import { Check, ChevronDown } from "lucide-react";
import { AI_NAMES, AI_PROVIDERS, DEFAULT_MODELS, MODEL_HINTS, modelLabel, type AiOptions, type AiProvider } from "@/lib/ai/provider-names";

/**
 * ChatGPT or Claude, and which of its models, next to each Dicter button: the AI that writes
 * from the text. The choice is remembered in the browser and shared by every switch on the page.
 */
const STORAGE_KEY = "cynes-ai-provider";
const modelKey = (provider: AiProvider) => `cynes-ai-model-${provider}`;
const listeners = new Set<() => void>();

function read(key: string) {
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private mode: kept for this page only */
  }
  listeners.forEach((listener) => listener());
}

/** "provider|openai model|claude model", a string so React can compare snapshots. */
const snapshot = () => `${read(STORAGE_KEY)}|${read(modelKey("openai"))}|${read(modelKey("claude"))}`;

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => event.key?.startsWith("cynes-ai-") && listener();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

let optionsOnce: Promise<AiOptions | null> | null = null;

function useOptions() {
  const [options, setOptions] = useState<AiOptions | null>(null);
  useEffect(() => {
    optionsOnce ??= apiFetch("/api/ai/providers")
      .then((response) => (response.ok ? (response.json() as Promise<AiOptions>) : null))
      .catch(() => null);
    let alive = true;
    void optionsOnce.then((value) => alive && setOptions(value));
    return () => {
      alive = false;
    };
  }, []);
  return options;
}

/**
 * The AI and model to send with a request: those chosen, or the other AI if only that one has
 * its key, and the AI's default model if the one remembered is no longer offered.
 */
export function useAiProvider() {
  const [stored, openaiModel, claudeModel] = useSyncExternalStore(subscribe, snapshot, () => "||").split("|");
  const options = useOptions();
  const chosen: AiProvider = stored === "claude" ? "claude" : "openai";
  const ready = (item: AiProvider) => !options || options[item].ready;
  const provider: AiProvider = !ready(chosen) && AI_PROVIDERS.some(ready) ? AI_PROVIDERS.find(ready)! : chosen;
  const models = options?.[provider].models ?? DEFAULT_MODELS[provider];
  const remembered = provider === "claude" ? claudeModel : openaiModel;
  const model = models.includes(remembered) ? remembered : models[0];
  return {
    provider,
    model,
    models,
    options,
    label: `${AI_NAMES[provider]} (${modelLabel(model)})`,
    /** Picks an AI and one of its models. */
    choose: (item: AiProvider, value: string) => {
      write(modelKey(item), value);
      write(STORAGE_KEY, item);
    },
  };
}

const MISSING: Record<AiProvider, string> = {
  openai: "Clé OPENAI_API_KEY manquante",
  claude: "Clé ANTHROPIC_API_KEY manquante",
};

/**
 * One button showing the AI and model that will write ("ChatGPT · gpt-6-luna"), opening a menu
 * of the models grouped by AI, each with a short hint.
 */
export function AiSwitch({ ai, disabled = false }: { ai: ReturnType<typeof useAiProvider>; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => !root.current?.contains(event.target as Node) && setOpen(false);
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      setOpen(false);
      root.current?.querySelector("button")?.focus();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  return (
    <div ref={root} className="relative inline-block normal-case">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        title="Choisir l’IA qui rédige"
        className="inline-flex h-9 items-center gap-2 border border-[#cfd5dd] bg-white px-3 text-sm font-semibold text-[#172033] hover:bg-[#f5f7f9] disabled:opacity-50"
      >
        <AiLogo provider={ai.provider} className="size-4 shrink-0" />
        {AI_NAMES[ai.provider]}
        <span className="font-normal text-[#687386]">· {modelLabel(ai.model)}</span>
        <ChevronDown size={15} className={`text-[#536074] transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>

      {open && (
        <div id={menuId} role="menu" aria-label="IA qui rédige" className="absolute left-0 top-full z-40 mt-1 w-[280px] border border-[#dfe4ea] bg-white py-1.5 shadow-[0_12px_32px_rgba(23,32,51,0.16)]">
          {AI_PROVIDERS.map((provider, index) => {
            const ready = ai.options ? ai.options[provider].ready : true;
            const models = ai.options?.[provider].models ?? DEFAULT_MODELS[provider];
            return (
              <div key={provider} role="group" aria-label={AI_NAMES[provider]} className={index ? "mt-1.5 border-t border-[#e5e9ef] pt-1.5" : ""}>
                <p className="flex items-center gap-2 px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-[#687386]">
                  <AiLogo provider={provider} className={`size-3.5 ${ready ? "" : "opacity-50 grayscale"}`} />
                  {AI_NAMES[provider]}
                  {!ready && <span className="ml-auto font-medium normal-case tracking-normal text-[#9aa3b2]">{MISSING[provider]}</span>}
                </p>
                {models.map((model) => {
                  const checked = ai.provider === provider && ai.model === model;
                  return (
                    <button
                      key={model}
                      type="button"
                      role="menuitemradio"
                      aria-checked={checked}
                      disabled={!ready}
                      onClick={() => {
                        ai.choose(provider, model);
                        setOpen(false);
                      }}
                      className={`flex w-full items-center gap-3 px-3 py-1.5 text-left hover:bg-[#f5f7f9] disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-transparent ${checked ? "bg-[#f0f7fc]" : ""}`}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold text-[#172033]">{modelLabel(model)}</span>
                        {MODEL_HINTS[model] && <span className="block text-xs text-[#687386]">{MODEL_HINTS[model]}</span>}
                      </span>
                      {checked && <Check size={16} className="shrink-0 text-[#238bd0]" aria-hidden />}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** The logos (from @lobehub/icons, MIT), to tell the two AIs apart at a glance. */
const LOGOS: Record<AiProvider, { path: string; color: string; evenOdd?: boolean }> = {
  openai: {
    color: "currentColor",
    evenOdd: true,
    path: "M9.205 8.658v-2.26c0-.19.072-.333.238-.428l4.543-2.616c.619-.357 1.356-.523 2.117-.523 2.854 0 4.662 2.212 4.662 4.566 0 .167 0 .357-.024.547l-4.71-2.759a.797.797 0 00-.856 0l-5.97 3.473zm10.609 8.8V12.06c0-.333-.143-.57-.429-.737l-5.97-3.473 1.95-1.118a.433.433 0 01.476 0l4.543 2.617c1.309.76 2.189 2.378 2.189 3.948 0 1.808-1.07 3.473-2.76 4.163zM7.802 12.703l-1.95-1.142c-.167-.095-.239-.238-.239-.428V5.899c0-2.545 1.95-4.472 4.591-4.472 1 0 1.927.333 2.712.928L8.23 5.067c-.285.166-.428.404-.428.737v6.898zM12 15.128l-2.795-1.57v-3.33L12 8.658l2.795 1.57v3.33L12 15.128zm1.796 7.23c-1 0-1.927-.332-2.712-.927l4.686-2.712c.285-.166.428-.404.428-.737v-6.898l1.974 1.142c.167.095.238.238.238.428v5.233c0 2.545-1.974 4.472-4.614 4.472zm-5.637-5.303l-4.544-2.617c-1.308-.761-2.188-2.378-2.188-3.948A4.482 4.482 0 014.21 6.327v5.423c0 .333.143.571.428.738l5.947 3.449-1.95 1.118a.432.432 0 01-.476 0zm-.262 3.9c-2.688 0-4.662-2.021-4.662-4.519 0-.19.024-.38.047-.57l4.686 2.71c.286.167.571.167.856 0l5.97-3.448v2.26c0 .19-.07.333-.237.428l-4.543 2.616c-.619.357-1.356.523-2.117.523zm5.899 2.83a5.947 5.947 0 005.827-4.756C22.287 18.339 24 15.84 24 13.296c0-1.665-.713-3.282-1.998-4.448.119-.5.19-.999.19-1.498 0-3.401-2.759-5.947-5.946-5.947-.642 0-1.26.095-1.88.31A5.962 5.962 0 0010.205 0a5.947 5.947 0 00-5.827 4.757C1.713 5.447 0 7.945 0 10.49c0 1.666.713 3.283 1.998 4.448-.119.5-.19 1-.19 1.499 0 3.401 2.759 5.946 5.946 5.946.642 0 1.26-.095 1.88-.309a5.96 5.96 0 004.162 1.713z",
  },
  claude: {
    color: "#D97757",
    path: "M4.709 15.955l4.72-2.647.08-.23-.08-.128H9.2l-.79-.048-2.698-.073-2.339-.097-2.266-.122-.571-.121L0 11.784l.055-.352.48-.321.686.06 1.52.103 2.278.158 1.652.097 2.449.255h.389l.055-.157-.134-.098-.103-.097-2.358-1.596-2.552-1.688-1.336-.972-.724-.491-.364-.462-.158-1.008.656-.722.881.06.225.061.893.686 1.908 1.476 2.491 1.833.365.304.145-.103.019-.073-.164-.274-1.355-2.446-1.446-2.49-.644-1.032-.17-.619a2.97 2.97 0 01-.104-.729L6.283.134 6.696 0l.996.134.42.364.62 1.414 1.002 2.229 1.555 3.03.456.898.243.832.091.255h.158V9.01l.128-1.706.237-2.095.23-2.695.08-.76.376-.91.747-.492.584.28.48.685-.067.444-.286 1.851-.559 2.903-.364 1.942h.212l.243-.242.985-1.306 1.652-2.064.73-.82.85-.904.547-.431h1.033l.76 1.129-.34 1.166-1.064 1.347-.881 1.142-1.264 1.7-.79 1.36.073.11.188-.02 2.856-.606 1.543-.28 1.841-.315.833.388.091.395-.328.807-1.969.486-2.309.462-3.439.813-.042.03.049.061 1.549.146.662.036h1.622l3.02.225.79.522.474.638-.079.485-1.215.62-1.64-.389-3.829-.91-1.312-.329h-.182v.11l1.093 1.068 2.006 1.81 2.509 2.33.127.578-.322.455-.34-.049-2.205-1.657-.851-.747-1.926-1.62h-.128v.17l.444.649 2.345 3.521.122 1.08-.17.353-.608.213-.668-.122-1.374-1.925-1.415-2.167-1.143-1.943-.14.08-.674 7.254-.316.37-.729.28-.607-.461-.322-.747.322-1.476.389-1.924.315-1.53.286-1.9.17-.632-.012-.042-.14.018-1.434 1.967-2.18 2.945-1.726 1.845-.414.164-.717-.37.067-.662.401-.589 2.388-3.036 1.44-1.882.93-1.086-.006-.158h-.055L4.132 18.56l-1.13.146-.487-.456.061-.746.231-.243 1.908-1.312-.006.006z",
  },
};

function AiLogo({ provider, className }: { provider: AiProvider; className?: string }) {
  const logo = LOGOS[provider];
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden focusable="false">
      <path d={logo.path} fill={logo.color} fillRule={logo.evenOdd ? "evenodd" : "nonzero"} />
    </svg>
  );
}
