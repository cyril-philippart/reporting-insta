import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth/session";
import { listAccounts } from "@/lib/accounts/store";
import { dismissAlert, getLastScan, listActiveAlerts } from "@/lib/alerts/store";
import { isScanRunning, scanAlerts } from "@/lib/alerts/scan";

const unauthorized = () => NextResponse.json({ error: "Votre session a expiré : reconnectez-vous." }, { status: 401 });

function view() {
  const accounts = new Set(listAccounts().map((account) => account.id));
  return {
    alerts: listActiveAlerts().filter((alert) => accounts.has(alert.accountId)),
    lastScanAt: getLastScan().finishedAt,
    scanning: isScanRunning(),
  };
}

export async function GET() {
  if (!(await isAuthenticated())) return unauthorized();
  return NextResponse.json(view());
}

/** { action: "scan" } checks every account now (in the background) · { action: "dismiss", key | keys } hides alerts. */
export async function POST(request: Request) {
  if (!(await isAuthenticated())) return unauthorized();
  const body = (await request.json().catch(() => ({}))) as { action?: string; key?: string; keys?: unknown };
  if (body.action === "scan") {
    void scanAlerts();
    return NextResponse.json(view());
  }
  // One alert ({ key }) or several at once ({ keys }: a whole section).
  const keys = typeof body.key === "string" ? [body.key] : Array.isArray(body.keys) ? body.keys.filter((key): key is string => typeof key === "string") : [];
  if (body.action === "dismiss" && keys.length) {
    for (const key of keys) dismissAlert(key);
    return NextResponse.json(view());
  }
  return NextResponse.json({ error: "Action inconnue." }, { status: 400 });
}
