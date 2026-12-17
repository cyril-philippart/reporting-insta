import { afterEach, describe, expect, it, vi } from "vitest";
import { authorizeUrl, exchangeCode, redirectUri } from "./oauth";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("connexion Instagram", () => {
  it("construit l’adresse d’autorisation", () => {
    const url = new URL(authorizeUrl("123", "https://exemple.fr/api/instagram/connect/callback", "etat"));
    expect(url.origin + url.pathname).toBe("https://www.instagram.com/oauth/authorize");
    expect(url.searchParams.get("client_id")).toBe("123");
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("state")).toBe("etat");
    expect(url.searchParams.get("scope")).toBe(
      "instagram_business_basic,instagram_business_manage_insights,instagram_business_manage_comments",
    );
  });

  it("utilise APP_URL pour l’adresse de retour, sinon l’adresse de la requête", () => {
    vi.stubEnv("APP_URL", "https://reporting.exemple.fr/");
    expect(redirectUri("http://127.0.0.1:3000/api/instagram/connect")).toBe(
      "https://reporting.exemple.fr/api/instagram/connect/callback",
    );
    vi.stubEnv("APP_URL", "");
    expect(redirectUri("http://localhost:3001/api/instagram/connect?email=a")).toBe(
      "http://localhost:3001/api/instagram/connect/callback",
    );
  });

  it("n’utilise jamais l’adresse interne du serveur en production", () => {
    vi.stubEnv("APP_URL", "");
    vi.stubEnv("NODE_ENV", "production");
    expect(redirectUri("https://0.0.0.0:3000/api/instagram/connect?email=a")).toBe(
      "https://reporting-insta.cynes.fr/api/instagram/connect/callback",
    );
  });

  it("échange le code (réponse emballée dans data) contre un token de 60 jours", async () => {
    vi.stubEnv("INSTAGRAM_APP_ID", "123");
    vi.stubEnv("INSTAGRAM_APP_SECRET", "secret");
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (input: string | URL, init?: RequestInit) => {
      calls.push(String(input));
      if (String(input).startsWith("https://api.instagram.com")) {
        expect((init?.body as URLSearchParams).get("code")).toBe("abc");
        return Response.json({ data: [{ access_token: "court", user_id: "1", permissions: "instagram_business_basic" }] });
      }
      return Response.json({ access_token: "long", token_type: "bearer", expires_in: 5_184_000 });
    });
    const result = await exchangeCode("abc#_", "https://exemple.fr/cb");
    expect(result.token).toBe("long");
    expect(result.permissions).toEqual(["instagram_business_basic"]);
    expect(Date.parse(result.expiresAt) - Date.now()).toBeGreaterThan(59 * 86_400_000);
    expect(calls).toHaveLength(2);
  });

  it("signale un code refusé par Instagram", async () => {
    vi.stubEnv("INSTAGRAM_APP_ID", "123");
    vi.stubEnv("INSTAGRAM_APP_SECRET", "secret");
    vi.stubGlobal("fetch", async () =>
      Response.json({ error_type: "OAuthException", code: 400, error_message: "Matching code was not found or was already used" }, { status: 400 }),
    );
    await expect(exchangeCode("abc", "https://exemple.fr/cb")).rejects.toThrow("Matching code was not found");
  });
});
