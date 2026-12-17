import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { isReviewerAccount, saveAccount, setTokenExpiry } from "@/lib/accounts/store";
import { scanAlerts } from "@/lib/alerts/scan";
import { unseal } from "@/lib/auth/session";
import { verifyInstagramToken } from "@/lib/instagram/client";
import { CALLBACK_PATH, exchangeCode, OAUTH_COOKIE, OAuthError, redirectUri } from "@/lib/instagram/oauth";

function sameState(a: string, b: string) {
  return a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

/**
 * Instagram sends the browser back here with a one-time code (or an error if the owner refused).
 * The session cookie is "strict" and does not come with this cross-site redirect: the state cookie,
 * set only for a signed-in agency member, is what proves the request is ours.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const redirect = redirectUri(request.url);
  const finish = (params: Record<string, string>) => {
    const response = NextResponse.redirect(new URL(`/parametres?${new URLSearchParams(params)}`, redirect));
    response.cookies.set(OAUTH_COOKIE, "", { path: CALLBACK_PATH, maxAge: 0 });
    return response;
  };

  let pending: { state?: string; email?: string; role?: string } = {};
  try {
    pending = JSON.parse(unseal((await cookies()).get(OAUTH_COOKIE)?.value ?? "") ?? "{}");
  } catch {
    /* Unreadable cookie: treated as missing. */
  }
  const state = url.searchParams.get("state") ?? "";
  if (!pending.state || !pending.email || !sameState(state, pending.state))
    return finish({ instagram: "error", message: "La demande de connexion a expiré. Recommencez depuis « Ajouter un compte »." });

  if (url.searchParams.get("error"))
    return finish({
      instagram: "error",
      message: url.searchParams.get("error_reason") === "user_denied" ? "La connexion a été annulée sur Instagram." : "Instagram n’a pas autorisé la connexion.",
    });

  const code = url.searchParams.get("code");
  if (!code) return finish({ instagram: "error", message: "Instagram n’a pas renvoyé de code de connexion." });

  try {
    const { token, expiresAt } = await exchangeCode(code, redirect);
    const account = await verifyInstagramToken(token);
    const reviewer = pending.role === "reviewer";
    // A reviewer only adds its own test accounts; it never replaces the token of one the agency follows.
    if (reviewer && isReviewerAccount(account.id) === false)
      return finish({ instagram: "error", message: "Ce compte Instagram est déjà suivi par l’agence : utilisez un compte de test." });
    saveAccount({ instagramUserId: account.id, username: account.username, token, clientEmail: pending.email, reviewer });
    setTokenExpiry(account.id, expiresAt);
    // Fills the overview and alerts of the new account without waiting for the next check.
    void scanAlerts();
    return finish({ instagram: "connected", username: account.username });
  } catch (error) {
    console.error("[instagram-connect]", error instanceof Error ? error.message : error);
    return finish({
      instagram: "error",
      message: error instanceof OAuthError ? error.message : "Le compte n’a pas pu être connecté. Réessayez dans un instant.",
    });
  }
}
