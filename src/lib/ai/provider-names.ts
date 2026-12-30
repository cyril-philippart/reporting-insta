/**
 * The AIs that can write from the agency's text (shared with the browser: no SDK here).
 * Only ChatGPT for now; the menu next to Dicter is ready for another one.
 */
export type AiProvider = "openai";

export const AI_PROVIDERS: AiProvider[] = ["openai"];

export const AI_NAMES: Record<AiProvider, string> = { openai: "ChatGPT" };

export function parseProvider(value: unknown): AiProvider {
  void value;
  return "openai";
}

/** Models offered in the menu when the server lists none. */
export const DEFAULT_MODELS: Record<AiProvider, string[]> = {
  openai: ["gpt-6-luna", "gpt-5.6-luna", "gpt-5.4-mini"],
};

/** The name shown for a model (OpenAI ids are shown as they are). */
export function modelLabel(model: string) {
  return model;
}

/** What the server offers for one AI: whether its key is set, and its models (the first is the default). */
export type AiOptions = Record<AiProvider, { ready: boolean; models: string[] }>;

/** A word on each known model, in the menu. */
export const MODEL_HINTS: Record<string, string> = {
  "gpt-6-luna": "Le plus récent",
  "gpt-5.6-luna": "Version précédente, très proche",
  "gpt-5.4-mini": "Plus simple et plus rapide",
  "gpt-5.4-nano": "Le plus basique",
};
