import { NextResponse } from "next/server";
import { clearSession, getRole } from "@/lib/auth/session";

/** Who is signed in: the interface hides what a reviewer cannot use. */
export async function GET() {
  const role = await getRole();
  if (!role) return NextResponse.json({ error: "Votre session a expiré : reconnectez-vous." }, { status: 401 });
  return NextResponse.json({ role });
}

/** Signs out. */
export async function DELETE() {
  await clearSession();
  return NextResponse.json({ ok: true });
}
