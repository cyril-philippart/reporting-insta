import { listTokenRefreshCandidates, recordTokenRefresh } from "../accounts/store";
import { isDemoAccount } from "../demo/accounts";

/**
 * Long-lived Instagram tokens expire 60 days after they were issued or last refreshed.
 * Meta only refreshes a token that is at least 24 hours old and not yet expired, so
 * tokens are refreshed once they are a week old: well past the 24h floor, and with
 * weeks of margin if the server is down for a while.
 * https://developers.facebook.com/docs/instagram-platform/reference/refresh_access_token/
 */
export const REFRESH_AFTER_MS = 7 * 86_400_000;
export const CHECK_INTERVAL_MS = 12 * 3_600_000;

export function isRefreshDue(issuedAt: string, now = Date.now()) {
  const issued = Date.parse(issuedAt);
  return Number.isNaN(issued) || now - issued >= REFRESH_AFTER_MS;
}

type RefreshPayload = { access_token?: string; expires_in?: number; error?: { message?: string; code?: number } };

async function refreshToken(token: string) {
  const url = new URL("https://graph.instagram.com/refresh_access_token");
  url.searchParams.set("grant_type", "ig_refresh_token");
  url.searchParams.set("access_token", token);
  const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(15_000) });
  const payload = (await response.json().catch(() => ({}))) as RefreshPayload;
  if (!response.ok || !payload.access_token || typeof payload.expires_in !== "number")
    // Meta's message never contains the token; the URL (which does) is never logged.
    throw new Error(`Meta ${response.status}${payload.error?.code ? ` (code ${payload.error.code})` : ""}: ${payload.error?.message ?? "réponse inattendue"}`);
  return { token: payload.access_token, expiresAt: new Date(Date.now() + payload.expires_in * 1000).toISOString() };
}

let running: Promise<void> | null = null;

/** Refreshes every stored token that is due. Safe to call concurrently. */
export function refreshDueTokens(): Promise<void> {
  running ??= (async () => {
    try {
      for (const account of listTokenRefreshCandidates()) {
        if (isDemoAccount(account.id) || !isRefreshDue(account.issuedAt)) continue;
        try {
          const refreshed = await refreshToken(account.token);
          recordTokenRefresh(account.id, refreshed.token, refreshed.expiresAt);
          console.info(`[token-refresh] @${account.username} renouvelé, expire le ${refreshed.expiresAt.slice(0, 10)}`);
        } catch (error) {
          console.error(`[token-refresh] @${account.username} non renouvelé — ${error instanceof Error ? error.message : "erreur inconnue"}`);
        }
      }
    } catch (error) {
      console.error(`[token-refresh] vérification impossible — ${error instanceof Error ? error.message : "erreur inconnue"}`);
    } finally {
      running = null;
    }
  })();
  return running;
}

let scheduled = false;

/** Checks at server start, then every 12 hours, for the lifetime of the process. */
export function scheduleTokenRefresh() {
  if (scheduled) return;
  scheduled = true;
  void refreshDueTokens();
  setInterval(() => void refreshDueTokens(), CHECK_INTERVAL_MS).unref();
}
