import { DEFAULT_MODELS, type AiOptions, type AiProvider } from "./provider-names";

/**
 * The AI that writes from what the agency typed or dictated: ChatGPT (OpenAI), with its model
 * chosen next to each Dicter button. Another AI would get the same instructions and facts and
 * answer in the same JSON shape, so the rest of the app does not care which one wrote.
 */
export { AI_NAMES, AI_PROVIDERS, parseProvider, type AiProvider } from "./provider-names";

/**
 * The models offered for one AI: OPENAI_MODELS (comma-separated) when set, else the defaults.
 * OPENAI_MODEL, when set, comes first (the default).
 */
export function providerModels(provider: AiProvider) {
  const env = process.env;
  const list = { openai: env.OPENAI_MODELS }[provider] ?? "";
  const main = { openai: env.OPENAI_MODEL }[provider];
  const models = list.split(",").map((item) => item.trim()).filter(Boolean);
  return [...new Set([main, ...(models.length ? models : DEFAULT_MODELS[provider])].filter((item): item is string => Boolean(item && /^[\w.:-]{1,80}$/.test(item))))];
}

/** The model asked if the server offers it, else the AI's default. */
export function pickModel(provider: AiProvider, model: unknown) {
  const models = providerModels(provider);
  return typeof model === "string" && models.includes(model) ? model : models[0];
}

/** Which AIs have their key set on the server (the others are shown, greyed out), and their models. */
export function configuredProviders(): AiOptions {
  return {
    openai: { ready: Boolean(process.env.OPENAI_API_KEY), models: providerModels("openai") },
  };
}

export const OPENAI_CREDIT_MESSAGE =
  "Plus de crédit OpenAI : ajoutez du crédit sur platform.openai.com (Settings › Billing), puis réessayez.";

export type AiRequest = {
  provider: AiProvider;
  /** One of the AI's models (see providerModels); its default otherwise. */
  model?: string;
  /** The rules (system prompt). */
  instructions: string;
  /** The facts, as JSON. */
  input: string;
  /** A JSON schema the answer must follow (strict: every property required, no extra one). */
  schema?: { name: string; schema: Record<string, unknown> };
  /** Room for the answer. */
  maxTokens: number;
  timeoutMs: number;
  /** For the server log. */
  label: string;
  /** Shown when the AI fails for another reason. */
  failMessage: string;
};

/** The answer's text (JSON when a schema is given). Throws an Error whose message can be shown as is. */
export async function askAi(request: AiRequest): Promise<string> {
  return askOpenAI(request);
}

/** "in 41h35m39.84s" (from OpenAI's 429) → "dans 41 h 36 min" ; "dans quelques minutes" when unknown or short. */
export function retryDelay(body: string) {
  const match = /try again in ((\d+)h)?((\d+)m)?(([\d.]+)s)?/i.exec(body);
  if (!match || !match[0].replace(/try again in/i, "").trim()) return "dans quelques minutes";
  const total = Number(match[2] ?? 0) * 3600 + Number(match[4] ?? 0) * 60 + Math.ceil(Number(match[6] ?? 0));
  if (total < 120) return "dans une minute ou deux";
  if (total < 3600) return `dans ${Math.ceil(total / 60)} min`;
  const hours = Math.floor(total / 3600);
  const minutes = Math.ceil((total % 3600) / 60);
  return `dans ${hours} h${minutes ? ` ${minutes} min` : ""}`;
}

type OpenAIResponse = { output?: Array<{ content?: Array<{ type?: string; text?: string }> }> };

async function askOpenAI(request: AiRequest) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("ChatGPT n’est pas configuré : ajoutez la clé OPENAI_API_KEY.");
  const model = pickModel("openai", request.model);
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      instructions: request.instructions,
      input: request.input,
      ...(request.schema ? { text: { format: { type: "json_schema", name: request.schema.name, strict: true, schema: request.schema.schema } } } : {}),
      max_output_tokens: request.maxTokens,
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(request.timeoutMs),
  });
  if (!response.ok) {
    const body = await response.text();
    console.error(`[${request.label}] OpenAI ${model}`, response.status, body.slice(0, 300));
    if (/insufficient_quota|credit_balance_exhausted/.test(body)) throw new Error(OPENAI_CREDIT_MESSAGE);
    if (response.status === 429) throw new Error(`OpenAI refuse la demande pour ${model} (limite de débit de l’API, erreur 429) : réessayez ${retryDelay(body)}, ou choisissez un autre modèle.`);
    if (response.status === 401) throw new Error("La clé OPENAI_API_KEY est refusée par OpenAI.");
    throw new Error(request.failMessage);
  }
  const payload = (await response.json()) as OpenAIResponse;
  const text = payload.output?.flatMap((item) => item.content ?? []).find((item) => item.type === "output_text")?.text;
  if (!text) throw new Error(request.failMessage);
  console.info(`[${request.label}] OpenAI ${model} ok`);
  return text;
}

