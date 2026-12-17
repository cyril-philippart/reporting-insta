import { NextResponse } from "next/server";
import { requireSession, visibleAccounts } from "@/lib/auth/access";
import type { Role } from "@/lib/auth/session";
import { dismissAlert, getLastScan, listActiveAlerts } from "@/lib/alerts/store";
import { isScanRunning, scanAlerts } from "@/lib/alerts/scan";

/** Alerts of the accounts this role may see (deleted accounts and, for a reviewer, the agency's are left out). */
function visibleIds(role: Role) {
  return new Set(visibleAccounts(role).map((account) => account.id));
}

function view(role: Role) {
  const accounts = visibleIds(role);
  return {
    alerts: listActiveAlerts().filter((alert) => accounts.has(alert.accountId)),
    lastScanAt: getLastScan().finishedAt,
    scanning: isScanRunning(),
  };
}

export async function GET() {
  const access = await requireSession();
  if (access.response) return access.response;
  return NextResponse.json(view(access.role));
}

/** { action: "scan" } checks every account now (in the background) · { action: "dismiss", key | keys } hides alerts. */
export async function POST(request: Request) {
  const access = await requireSession();
  if (access.response) return access.response;
  const { role } = access;
  const body = (await request.json().catch(() => ({}))) as { action?: string; key?: string; keys?: unknown };
  if (body.action === "scan") {
    void scanAlerts();
    return NextResponse.json(view(role));
  }
  // One alert ({ key }) or several at once ({ keys }: a whole section).
  const keys = typeof body.key === "string" ? [body.key] : Array.isArray(body.keys) ? body.keys.filter((key): key is string => typeof key === "string") : [];
  if (body.action === "dismiss" && keys.length) {
    // Only alerts the user can see: a reviewer cannot hide the agency's.
    const allowed = new Set(view(role).alerts.map((alert) => alert.key));
    for (const key of keys) if (allowed.has(key)) dismissAlert(key);
    return NextResponse.json(view(role));
  }
  return NextResponse.json({ error: "Action inconnue." }, { status: 400 });
}
