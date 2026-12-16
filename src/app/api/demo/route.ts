import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth/session";
import { deleteAccount, listAccounts, saveAccount, setTokenExpiry } from "@/lib/accounts/store";
import { pruneAlerts } from "@/lib/alerts/store";
import { isScanRunning, scanAlerts } from "@/lib/alerts/scan";
import { deleteAccountCampaigns } from "@/lib/campaigns/store";
import { DEMO_PROFILES, isDemoAccount } from "@/lib/demo/accounts";

/**
 * { action: "add" } creates the demonstration accounts (fictitious figures, no e-mail ever sent)
 * · { action: "remove" } deletes them with their reports and alerts. Local development only.
 */
export async function POST(request: Request) {
  if (process.env.NODE_ENV === "production") return NextResponse.json({ error: "Introuvable." }, { status: 404 });
  if (!(await isAuthenticated()))
    return NextResponse.json({ error: "Votre session a expiré : reconnectez-vous." }, { status: 401 });
  const { action } = (await request.json().catch(() => ({}))) as { action?: string };

  if (action === "add") {
    for (const profile of DEMO_PROFILES) {
      saveAccount({ instagramUserId: profile.id, username: profile.username, token: "demo", clientEmail: profile.email });
      setTokenExpiry(
        profile.id,
        profile.tokenExpiresInDays ? new Date(Date.now() + profile.tokenExpiresInDays * 86_400_000).toISOString() : null,
      );
    }
    // Waits for the alerts, so they are there as soon as the page reloads them. A scan already
    // running started before these accounts existed: let it finish, then check again.
    if (isScanRunning()) await scanAlerts();
    await scanAlerts();
    return NextResponse.json({ added: DEMO_PROFILES.length });
  }

  if (action === "remove") {
    const demo = listAccounts().filter((account) => isDemoAccount(account.id));
    for (const account of demo) {
      deleteAccount(account.id);
      deleteAccountCampaigns(account.id);
    }
    pruneAlerts(listAccounts().map((account) => account.id));
    return NextResponse.json({ removed: demo.length });
  }

  return NextResponse.json({ error: "Action inconnue." }, { status: 400 });
}
