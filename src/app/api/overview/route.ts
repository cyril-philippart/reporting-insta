import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth/session";
import { listAccounts } from "@/lib/accounts/store";
import { getAccountSnapshot, listActiveAlerts } from "@/lib/alerts/store";
import { isScanRunning } from "@/lib/alerts/scan";

/** One account's overview: figures from the last check and its open alerts. */
export async function GET(request: Request) {
  if (!(await isAuthenticated()))
    return NextResponse.json({ error: "Votre session a expiré : reconnectez-vous." }, { status: 401 });
  const accountId = new URL(request.url).searchParams.get("accountId") ?? "";
  if (!listAccounts().some((account) => account.id === accountId))
    return NextResponse.json({ error: "Compte Instagram introuvable." }, { status: 404 });
  const stored = getAccountSnapshot(accountId);
  return NextResponse.json({
    snapshot: stored?.snapshot ?? null,
    checkedAt: stored?.checkedAt ?? null,
    alerts: listActiveAlerts().filter((alert) => alert.accountId === accountId),
    scanning: isScanRunning(),
  });
}
