import { afterEach, describe, expect, it, vi } from "vitest";
import { askAi, configuredProviders, parseProvider, pickModel, providerModels, retryDelay } from "./provider";
import { modelLabel } from "./provider-names";

const base = { instructions: "règles", input: "{}", maxTokens: 100, timeoutMs: 5_000, label: "test", failMessage: "Échec." };
const env = { ...process.env };

afterEach(() => {
  process.env = { ...env };
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("parseProvider", () => {
  it("defaults to ChatGPT", () => {
    expect(parseProvider("claude")).toBe("claude");
    expect(parseProvider("openai")).toBe("openai");
    expect(parseProvider(undefined)).toBe("openai");
    expect(parseProvider("gemini")).toBe("openai");
  });
});

describe("modelLabel", () => {
  it("names Claude's models", () => {
    expect(modelLabel("claude-sonnet-5-6")).toBe("Sonnet 5.6");
    expect(modelLabel("claude-opus-5")).toBe("Opus 5");
    expect(modelLabel("gpt-5.6-luna")).toBe("gpt-5.6-luna");
  });
});

describe("retryDelay", () => {
  it("reads OpenAI's delay", () => {
    expect(retryDelay("Please try again in 41h35m39.84s. Visit")).toBe("dans 41 h 36 min");
    expect(retryDelay("Please try again in 12m3s.")).toBe("dans 13 min");
    expect(retryDelay("Please try again in 20s.")).toBe("dans une minute ou deux");
    expect(retryDelay("rate limited")).toBe("dans quelques minutes");
  });
});

describe("configuredProviders", () => {
  it("tells which keys are set, without giving them", () => {
    process.env.OPENAI_API_KEY = "sk-test";
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.OPENAI_MODEL;
    delete process.env.OPENAI_MODELS;
    expect(configuredProviders()).toMatchObject({ openai: { ready: true, models: ["gpt-6-luna", "gpt-5.6-luna", "gpt-5.4-mini"] }, claude: { ready: false } });
  });

  it("lists the models from the environment, the main one first, and refuses others", () => {
    process.env.OPENAI_MODEL = "gpt-5.6-luna";
    process.env.OPENAI_MODELS = "gpt-6-luna, gpt-5.6-luna ,bad model";
    expect(providerModels("openai")).toEqual(["gpt-5.6-luna", "gpt-6-luna"]);
    expect(pickModel("openai", "gpt-6-luna")).toBe("gpt-6-luna");
    expect(pickModel("openai", "gpt-4o")).toBe("gpt-5.6-luna");
    expect(pickModel("openai", undefined)).toBe("gpt-5.6-luna");
  });
});

describe("askAi", () => {
  it("says which key is missing", async () => {
    delete process.env.OPENAI_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
    await expect(askAi({ ...base, provider: "openai" })).rejects.toThrow("OPENAI_API_KEY");
    await expect(askAi({ ...base, provider: "claude" })).rejects.toThrow("ANTHROPIC_API_KEY");
  });

  it("returns ChatGPT's text and explains its rate limit", async () => {
    process.env.OPENAI_API_KEY = "sk-test";
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ output: [{ content: [{ type: "output_text", text: '{"ok":true}' }] }] })))
      .mockResolvedValueOnce(new Response('{"error":{"code":"rate_limit_exceeded"}}', { status: 429 }));
    vi.stubGlobal("fetch", fetch);
    await expect(askAi({ ...base, provider: "openai", schema: { name: "x", schema: { type: "object" } } })).resolves.toBe('{"ok":true}');
    expect(JSON.parse(fetch.mock.calls[0][1].body).text.format).toMatchObject({ type: "json_schema", name: "x", strict: true });
    await expect(askAi({ ...base, provider: "openai" })).rejects.toThrow("OpenAI refuse la demande pour gpt-6-luna (limite de débit");
  });

  it("sends Claude the rules, the facts and the schema, and explains its errors", async () => {
    process.env.ANTHROPIC_API_KEY = "sk-ant-test";
    vi.spyOn(console, "error").mockImplementation(() => {});
    const error = (status: number, message: string) =>
      new Response(JSON.stringify({ type: "error", error: { type: "x", message } }), { status, headers: { "content-type": "application/json" } });
    // The SDK retries a rate limit once by itself.
    const fetch = vi.fn().mockResolvedValueOnce(error(429, "rate limited")).mockResolvedValueOnce(error(429, "rate limited")).mockResolvedValueOnce(error(400, "Your credit balance is too low to access the Anthropic API."));
    vi.stubGlobal("fetch", fetch);
    await expect(askAi({ ...base, provider: "claude", schema: { name: "x", schema: { type: "object" } } })).rejects.toThrow("Anthropic refuse la demande pour Opus 5.6 (limite de débit");
    const [url, init] = fetch.mock.calls[0];
    expect(String(url)).toContain("api.anthropic.com/v1/messages");
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({ system: "règles", messages: [{ role: "user", content: "{}" }], stream: true, output_config: { format: { type: "json_schema", schema: { type: "object" } } } });
    await expect(askAi({ ...base, provider: "claude" })).rejects.toThrow("Plus de crédit Claude");
  });
});
