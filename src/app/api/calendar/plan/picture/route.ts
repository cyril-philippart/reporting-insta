import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/access";
import { getSavedPlan } from "@/lib/calendar/plans";
import { getMediaPicture } from "@/lib/instagram/client";

/** Fresh picture URLs, kept an hour: Instagram's own URLs last longer than that. */
const cache = new Map<string, { url: string; until: number }>();
const HOUR = 3_600_000;

/**
 * GET ?accountId=…&id=… — the picture of a past post shown as an example in the account's
 * plan, as a redirect to Instagram. Only posts the saved plan points at can be asked for.
 */
export async function GET(request: Request) {
  const access = await requireAdmin();
  if (access.response) return access.response;
  const params = new URL(request.url).searchParams;
  const accountId = params.get("accountId") ?? "";
  const id = params.get("id") ?? "";
  const known = getSavedPlan(accountId)?.references?.some((reference) => reference.id === id);
  if (!known) return new NextResponse(null, { status: 404 });

  const key = `${accountId}:${id}`;
  const cached = cache.get(key);
  let url = cached && cached.until > Date.now() ? cached.url : undefined;
  if (!url) {
    url = (await getMediaPicture(accountId, id).catch(() => null)) ?? undefined;
    if (!url) return new NextResponse(null, { status: 404 });
    if (cache.size > 500) cache.clear();
    cache.set(key, { url, until: Date.now() + HOUR });
  }
  return NextResponse.redirect(url, { status: 302, headers: { "Cache-Control": "private, max-age=1800" } });
}
