import { NextResponse } from "next/server";
import { requireAccount } from "@/lib/auth/access";
import { getProfilePicture } from "@/lib/instagram/client";

/** Profile picture URLs (or their absence), kept a few hours: Instagram's own URLs expire. */
const cache = new Map<string, { url: string | null; until: number }>();
const HOUR = 3_600_000;

/** GET — the account's Instagram profile picture, as a redirect; 404 when there is none. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireAccount(id);
  if (access.response) return access.response;

  const cached = cache.get(id);
  let url = cached && cached.until > Date.now() ? cached.url : undefined;
  if (url === undefined) {
    try {
      url = await getProfilePicture(id);
      cache.set(id, { url, until: Date.now() + (url ? 6 : 1) * HOUR });
    } catch {
      // Not cached: a passing error should not hide the picture for long.
      url = null;
    }
  }
  if (!url) return new NextResponse(null, { status: 404, headers: { "Cache-Control": "private, max-age=600" } });
  return NextResponse.redirect(url, { status: 302, headers: { "Cache-Control": "private, max-age=3600" } });
}
