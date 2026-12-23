import Anthropic from "@anthropic-ai/sdk";
import { DEFAULT_MODELS, modelLabel, type AiOptions, type AiProvider } from "./provider-names";

/**
 * The AI that writes from what the agency typed or dictated: ChatGPT (OpenAI) or Claude
 * (Anthropic), chosen next to each Dicter button. Both get the same instructions and facts and
 * answer in the same JSON shape, so the rest of the app does not care which one wrote.
 */
export { AI_NAMES, AI_PROVIDERS, parseProvider, type AiProvider } from "./provider-names";

/**
 * The models offered for one AI: OPENAI_MODELS / ANTHROPIC_MODELS (comma-separated) when set,
 * else the defaults. OPENAI_MODEL / ANTHROPIC_MODEL, when set, comes first (the default).
 */
export function providerModels(provider: AiProvider) {
  const env = process.env;
  const list = (provider === "claude" ? env.ANTHROPIC_MODELS : env.OPENAI_MODELS) ?? "";
  const main = provider === "claude" ? env.ANTHROPIC_MODEL : env.OPENAI_MODEL;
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
    claude: { ready: Boolean(process.env.ANTHROPIC_API_KEY), models: providerModels("claude") },
  };
}

export const OPENAI_CREDIT_MESSAGE =
  "Plus de crédit OpenAI : ajoutez du crédit sur platform.openai.com (Settings › Billing), puis réessayez.";
export const CLAUDE_CREDIT_MESSAGE =
  "Plus de crédit Claude : ajoutez du crédit sur platform.claude.com (Settings › Billing), puis réessayez.";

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
  /** Room for the answer (Claude also thinks within it, so it gets more). */
  maxTokens: number;
  timeoutMs: number;
  /** For the server log. */
  label: string;
  /** Shown when the AI fails for another reason. */
  failMessage: string;
};

/** The answer's text (JSON when a schema is given). Throws an Error whose message can be shown as is. */
export async function askAi(request: AiRequest): Promise<string> {
  return request.provider === "claude" ? askClaude(request) : askOpenAI(request);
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
  if (!apiKey) throw new Error("ChatGPT n’est pas configuré : ajoutez la clé OPENAI_API_KEY, ou choisissez Claude.");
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
    if (response.status === 429) throw new Error(`OpenAI refuse la demande pour ${model} (limite de débit de l’API, erreur 429) : réessayez ${retryDelay(body)}, ou choisissez un autre modèle ou Claude.`);
    if (response.status === 401) throw new Error("La clé OPENAI_API_KEY est refusée par OpenAI.");
    throw new Error(request.failMessage);
  }
  const payload = (await response.json()) as OpenAIResponse;
  const text = payload.output?.flatMap((item) => item.content ?? []).find((item) => item.type === "output_text")?.text;
  if (!text) throw new Error(request.failMessage);
  console.info(`[${request.label}] OpenAI ${model} ok`);
  return text;
}

async function askClaude(request: AiRequest) {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("Claude n’est pas configuré : ajoutez la clé ANTHROPIC_API_KEY, ou choisissez ChatGPT.");
  const model = pickModel("claude", request.model);
  const client = new Anthropic({ timeout: request.timeoutMs, maxRetries: 1 });
  try {
    // Streamed so a long plan does not hit the HTTP timeout; finalMessage() gathers the whole answer.
    const message = await client.beta.messages
      .stream({
        model,
        // Thinking (always on) counts within max_tokens: leave it room on top of the answer.
        max_tokens: Math.max(16_000, request.maxTokens * 2),
        system: request.instructions,
        messages: [{ role: "user", content: request.input }],
        output_config: {
          effort: "medium",
          ...(request.schema ? { format: { type: "json_schema" as const, schema: request.schema.schema } } : {}),
        },
        // If a safety filter declines (unlikely here), another Claude model answers instead.
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
      })
      .finalMessage();
    const stop = message.stop_reason as string;
    if (stop !== "end_turn") console.error(`[${request.label}] Claude ${model} stop: ${stop}`);
    if (stop === "refusal") throw new Error("Claude a refusé cette demande : reformulez, ou choisissez ChatGPT.");
    if (stop === "max_tokens") throw new Error("La réponse de l’IA est incomplète. Réessayez, ou demandez moins de posts.");
    if (stop === "schema_enforcement_failed") throw new Error(request.failMessage);
    const text = message.content
      .map((block) => (block.type === "text" ? block.text : ""))
      .join("")
      .trim();
    if (!text) throw new Error(request.failMessage);
    console.info(`[${request.label}] Claude ${model} ok (${stop})`);
    return text;
  } catch (error) {
    if (error instanceof Anthropic.APIError) console.error(`[${request.label}] Claude ${model}`, error.status, error.message.slice(0, 300));
    if (error instanceof Anthropic.RateLimitError) throw new Error(`Anthropic refuse la demande pour ${modelLabel(model)} (limite de débit de l’API, erreur 429) : réessayez dans quelques minutes, ou choisissez un autre modèle ou ChatGPT.`);
    if (error instanceof Anthropic.AuthenticationError) throw new Error("La clé ANTHROPIC_API_KEY est refusée par Anthropic.");
    if (error instanceof Anthropic.APIError) {
      if (/credit balance/i.test(error.message)) throw new Error(CLAUDE_CREDIT_MESSAGE);
      throw new Error(request.failMessage);
    }
    throw error;
  }
}
