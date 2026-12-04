import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth/session";
import { acknowledgeTokenRefreshNotices, listTokenRefreshNotices } from "@/lib/accounts/store";

/** Tokens renewed in the background that have not been shown to the user yet. */
export async function GET() {
  if (!(await isAuthenticated()))
    return NextResponse.json({ error: "Votre session a expiré : reconnectez-vous." }, { status: 401 });
  return NextResponse.json(listTokenRefreshNotices());
}

/** Marks the given notices as seen. */
export async function POST(request: Request) {
  if (!(await isAuthenticated()))
    return NextResponse.json({ error: "Votre session a expiré : reconnectez-vous." }, { status: 401 });
  const { ids } = await request.json().catch(() => ({ ids: [] }));
  acknowledgeTokenRefreshNotices(Array.isArray(ids) ? ids.map(String) : []);
  return NextResponse.json({ ok: true });
}
