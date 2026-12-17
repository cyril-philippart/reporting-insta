import { NextResponse } from "next/server";
import { createSession, passwordRole } from "@/lib/auth/session";

/** The agency's password opens everything; the reviewers' password, their test accounts only. */
export async function POST(request: Request) {
  const { password } = await request.json();
  const role = passwordRole(String(password ?? ""));
  if (!role) return NextResponse.json({ error: "Mot de passe incorrect." }, { status: 401 });
  await createSession(role);
  return NextResponse.json({ ok: true, role });
}
