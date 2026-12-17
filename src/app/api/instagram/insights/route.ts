import { NextRequest, NextResponse } from "next/server";
import { getInstagramReport, InstagramApiError } from "@/lib/instagram/client";
import { validateInsightsPeriod } from "@/lib/reporting/dates";
import { requireAccount, requireAdmin } from "@/lib/auth/access";

export async function GET(request: NextRequest) {
  const accountId = request.nextUrl.searchParams.get("accountId") ?? undefined;
  // Without an account, the server's fallback token is used: agency only.
  const access = accountId ? await requireAccount(accountId) : await requireAdmin();
  if (access.response) return access.response;
  try {
    const start = request.nextUrl.searchParams.get("start") ?? "";
    const end = request.nextUrl.searchParams.get("end") ?? "";
    validateInsightsPeriod(start, end);
    return NextResponse.json(await getInstagramReport(start, end, accountId));
  } catch (error) {
    const status = error instanceof InstagramApiError ? error.status : 400;
    const message = error instanceof InstagramApiError
      ? error.message
      : error instanceof Error ? error.message : "Requête invalide.";
    return NextResponse.json({ error: message }, { status });
  }
}
