import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/access";
import { CampaignError, getAccountReports, getCampaign, prepareCampaign, sendCampaign } from "@/lib/campaigns/service";
import { recentMonths } from "@/lib/campaigns/months";


function failure(error: unknown) {
  if (error instanceof CampaignError) return NextResponse.json({ error: error.message }, { status: 400 });
  console.error("[campaigns]", error instanceof Error ? error.message : error);
  return NextResponse.json({ error: "Une erreur inattendue est survenue." }, { status: 500 });
}

/** The month's reports (defaults to the last complete month), or with `accountId` every month of one account. */
export async function GET(request: NextRequest) {
  const access = await requireAdmin();
  if (access.response) return access.response;
  try {
    const accountId = request.nextUrl.searchParams.get("accountId");
    if (accountId) return NextResponse.json(getAccountReports(accountId));
    return NextResponse.json(getCampaign(request.nextUrl.searchParams.get("month") || recentMonths(1)[0]));
  } catch (error) {
    return failure(error);
  }
}

/** { month, action: "prepare" | "send", accountIds? }: starts a background job, then poll GET. */
export async function POST(request: Request) {
  const access = await requireAdmin();
  if (access.response) return access.response;
  try {
    const { month, action, accountIds } = (await request.json()) as { month?: unknown; action?: unknown; accountIds?: unknown };
    const ids = Array.isArray(accountIds) ? accountIds.map(String) : undefined;
    if (typeof month !== "string") throw new CampaignError("Mois invalide.");
    if (action === "prepare") prepareCampaign(month, ids);
    else if (action === "send") sendCampaign(month, ids ?? []);
    else throw new CampaignError("Action inconnue.");
    return NextResponse.json(getCampaign(month));
  } catch (error) {
    return failure(error);
  }
}
