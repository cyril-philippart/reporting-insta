import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { getRole, seal } from "@/lib/auth/session";
import { EMAIL_PATTERN } from "@/lib/email/report-mail";
import { authorizeUrl, CALLBACK_PATH, OAUTH_COOKIE, oauthConfig, redirectUri } from "@/lib/instagram/oauth";

/**
 * GET ?email=… — sends the browser to Instagram to connect an account. The client's e-mail and a
 * random state wait in a short-lived cookie until Instagram sends the browser back.
 */
export async function GET(request: Request) {
  const settings = (params: Record<string, string>) =>
    NextResponse.redirect(new URL(`/parametres?${new URLSearchParams(params)}`, redirectUri(request.url)));
  const role = await getRole();
  if (!role) return settings({ instagram: "error", message: "Votre session a expiré : reconnectez-vous." });

  const email = String(new URL(request.url).searchParams.get("email") ?? "").trim().toLowerCase();
  if (!EMAIL_PATTERN.test(email)) return settings({ instagram: "error", message: "Adresse e-mail invalide." });
  const config = oauthConfig();
  if (!config)
    return settings({
      instagram: "error",
      message: "La connexion Instagram n’est pas encore configurée sur le serveur (INSTAGRAM_APP_ID et INSTAGRAM_APP_SECRET).",
    });

  const state = randomBytes(24).toString("hex");
  const response = NextResponse.redirect(authorizeUrl(config.clientId, redirectUri(request.url), state));
  // The role travels too: the session cookie ("strict") does not come back with Instagram's redirect.
  // Signed, so a reviewer cannot turn its connection into an agency one.
  response.cookies.set(OAUTH_COOKIE, seal(JSON.stringify({ state, email, role })), {
    httpOnly: true,
    // "lax": the cookie must come back with Instagram's redirect, a navigation from another site.
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: CALLBACK_PATH,
    maxAge: 15 * 60,
  });
  return response;
}
