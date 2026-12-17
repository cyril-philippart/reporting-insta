import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/access";
import { acknowledgeTokenRefreshNotices, listTokenRefreshNotices } from "@/lib/accounts/store";

/** Tokens renewed in the background that have not been shown to the user yet. */
export async function GET() {
  const access = await requireAdmin();
  if (access.response) return access.response;
  return NextResponse.json(listTokenRefreshNotices());
}

/** Marks the given notices as seen. */
export async function POST(request: Request) {
  const access = await requireAdmin();
  if (access.response) return access.response;
  const { ids } = await request.json().catch(() => ({ ids: [] }));
  acknowledgeTokenRefreshNotices(Array.isArray(ids) ? ids.map(String) : []);
  return NextResponse.json({ ok: true });
}
