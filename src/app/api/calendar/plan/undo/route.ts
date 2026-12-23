import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/access";
import { resetPlan, undoPlanAdditions } from "@/lib/calendar/plans";

/**
 * POST { accountId, keys?, reset? } — takes the plan's suggestions back out of the calendar (the
 * keys given, or all of them); with reset, deletes the plan too. Published posts stay.
 */
export async function POST(request: Request) {
  const access = await requireAdmin();
  if (access.response) return access.response;
  const body = (await request.json().catch(() => ({}))) as { accountId?: unknown; keys?: unknown; reset?: unknown };
  const accountId = typeof body.accountId === "string" ? body.accountId : "";
  if (!accountId) return NextResponse.json({ error: "Compte manquant." }, { status: 400 });
  if (body.reset === true) return NextResponse.json({ ...resetPlan(accountId), plan: null });
  const keys = Array.isArray(body.keys) ? body.keys.filter((key): key is string => typeof key === "string") : undefined;
  const undone = undoPlanAdditions(accountId, keys);
  if (!undone) return NextResponse.json({ error: "Aucun planning enregistré pour ce compte." }, { status: 404 });
  return NextResponse.json(undone);
}
