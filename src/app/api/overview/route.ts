import { NextResponse } from "next/server";
import { requireAccount } from "@/lib/auth/access";
import { getAccountSnapshot, listActiveAlerts } from "@/lib/alerts/store";
import { isScanRunning } from "@/lib/alerts/scan";

/** One account's overview: figures from the last check and its open alerts. */
export async function GET(request: Request) {
  const accountId = new URL(request.url).searchParams.get("accountId") ?? "";
  const access = await requireAccount(accountId);
  if (access.response) return access.response;
  const stored = getAccountSnapshot(accountId);
  return NextResponse.json({
    snapshot: stored?.snapshot ?? null,
    checkedAt: stored?.checkedAt ?? null,
    alerts: listActiveAlerts().filter((alert) => alert.accountId === accountId),
    scanning: isScanRunning(),
  });
}
