/**
 * Instagram Business Login: the account owner signs in on instagram.com and grants the app its
 * permissions, then Instagram sends a one-time code back to the callback, exchanged here for a
 * 60-day token. https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/business-login
 */

/**
 * Asked at each connection: only what Meta's App Review has approved, or a live app refuses the
 * sign-in of anyone without a role on it. instagram_business_manage_comments comes back with the
 * comment inbox, once the app is live (in development mode the API returns no comments at all).
 */
export const INSTAGRAM_SCOPES = ["instagram_business_basic", "instagram_business_manage_insights"] as const;

export const OAUTH_COOKIE = "cynes_ig_oauth";
export const CALLBACK_PATH = "/api/instagram/connect/callback";

export class OAuthError extends Error {}

/** Instagram app ID and secret, from "API setup with Instagram login" in the Meta dashboard. */
export function oauthConfig() {
  const clientId = process.env.INSTAGRAM_APP_ID?.trim();
  const clientSecret = process.env.INSTAGRAM_APP_SECRET?.trim();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

const PRODUCTION_URL = "https://reporting-insta.cynes.fr";

/**
 * Must match, character for character, one of the redirect URIs declared in the Meta dashboard.
 * Behind the proxy the server sees itself as 0.0.0.0:3000, so production never uses the request's
 * address: APP_URL, or the public address the rest of the app also defaults to.
 */
export function redirectUri(requestUrl: string) {
  const fallback = process.env.NODE_ENV === "production" ? PRODUCTION_URL : new URL(requestUrl).origin;
  const base = (process.env.APP_URL || fallback).replace(/\/$/, "");
  return `${base}${CALLBACK_PATH}`;
}

export function authorizeUrl(clientId: string, redirect: string, state: string) {
  const url = new URL("https://www.instagram.com/oauth/authorize");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirect);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", INSTAGRAM_SCOPES.join(","));
  url.searchParams.set("state", state);
  // Always ask which account to connect, even if the browser is already signed in to another one.
  url.searchParams.set("force_reauth", "true");
  return url.toString();
}

type ShortLived = { access_token?: string; user_id?: string | number; permissions?: string | string[] };
type TokenPayload = ShortLived & {
  data?: ShortLived[];
  expires_in?: number;
  error_message?: string;
  error?: { message?: string };
};

async function read(response: Response) {
  return (await response.json().catch(() => ({}))) as TokenPayload;
}

/** The one-time code (valid one hour) for a short-lived token, then for a 60-day one. */
export async function exchangeCode(code: string, redirect: string) {
  const config = oauthConfig();
  if (!config) throw new OAuthError("La connexion Instagram n’est pas configurée sur le serveur.");

  const form = new URLSearchParams({
    client_id: config.clientId,
    client_secret: config.clientSecret,
    grant_type: "authorization_code",
    redirect_uri: redirect,
    // Instagram appends "#_" to the code in the redirect; it is not part of it.
    code: code.replace(/#_$/, ""),
  });
  const shortResponse = await fetch("https://api.instagram.com/oauth/access_token", {
    method: "POST",
    body: form,
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const shortPayload = await read(shortResponse);
  // Documented as { data: [{ access_token, user_id, permissions }] }; older answers were not wrapped.
  const short = shortPayload.data?.[0] ?? shortPayload;
  if (!shortResponse.ok || !short.access_token)
    throw new OAuthError(`Instagram a refusé la connexion : ${shortPayload.error_message ?? shortPayload.error?.message ?? "réponse inattendue"}.`);

  const longUrl = new URL("https://graph.instagram.com/access_token");
  longUrl.searchParams.set("grant_type", "ig_exchange_token");
  longUrl.searchParams.set("client_secret", config.clientSecret);
  longUrl.searchParams.set("access_token", short.access_token);
  const longResponse = await fetch(longUrl, { cache: "no-store", signal: AbortSignal.timeout(15_000) });
  const long = await read(longResponse);
  if (!longResponse.ok || !long.access_token || typeof long.expires_in !== "number")
    throw new OAuthError(`Le token longue durée n’a pas pu être obtenu : ${long.error?.message ?? "réponse inattendue"}.`);

  const granted = Array.isArray(short.permissions) ? short.permissions : String(short.permissions ?? "").split(",");
  return {
    token: long.access_token,
    expiresAt: new Date(Date.now() + long.expires_in * 1000).toISOString(),
    permissions: granted.map((permission) => permission.trim()).filter(Boolean),
  };
}
