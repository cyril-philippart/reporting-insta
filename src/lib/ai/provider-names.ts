/** The AIs that can write from the agency's text (shared with the browser: no SDK here). */
export type AiProvider = "openai" | "claude";

export const AI_PROVIDERS: AiProvider[] = ["openai", "claude"];

export const AI_NAMES: Record<AiProvider, string> = { openai: "ChatGPT", claude: "Claude" };

export function parseProvider(value: unknown): AiProvider {
  return value === "claude" ? "claude" : "openai";
}

/** Models offered in the menu next to ChatGPT / Claude when the server lists none. */
export const DEFAULT_MODELS: Record<AiProvider, string[]> = {
  openai: ["gpt-6-luna", "gpt-5.6-luna", "gpt-5.4-mini"],
  claude: ["claude-opus-5-6", "claude-sonnet-5-6", "claude-haiku-5-5"],
};

/** "claude-sonnet-5-6" → "Sonnet 5.6"; OpenAI ids are shown as they are. */
export function modelLabel(model: string) {
  const claude = /^claude-([a-z]+)-(\d+)(?:-(\d+))?$/.exec(model);
  if (!claude) return model;
  return `${claude[1][0].toUpperCase()}${claude[1].slice(1)} ${claude[2]}${claude[3] ? `.${claude[3]}` : ""}`;
}

/** What the server offers for one AI: whether its key is set, and its models (the first is the default). */
export type AiOptions = Record<AiProvider, { ready: boolean; models: string[] }>;

/** A word on each known model, in the menu. */
export const MODEL_HINTS: Record<string, string> = {
  "gpt-6-luna": "Le plus récent",
  "gpt-5.6-luna": "Version précédente, très proche",
  "gpt-5.4-mini": "Plus simple et plus rapide",
  "gpt-5.4-nano": "Le plus basique",
  "claude-opus-5-6": "Le plus fin",
  "claude-sonnet-5-6": "Très bon, deux fois moins cher",
  "claude-haiku-5-5": "Rapide et économique",
};
