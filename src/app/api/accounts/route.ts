import { NextResponse } from "next/server";
import { requireAccount, requireAdmin, requireSession, visibleAccounts } from "@/lib/auth/access";
import { purgeAccount } from "@/lib/accounts/purge";
import {
  saveAccount,
  updateAccountEmail,
} from "@/lib/accounts/store";
import { verifyInstagramToken } from "@/lib/instagram/client";
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** The accounts the user may see: all for the agency, the ones they connected for a reviewer. */
export async function GET() {
  const access = await requireSession();
  if (access.response) return access.response;
  return NextResponse.json(visibleAccounts(access.role));
}
/** Pasting a token: agency only (reviewers connect through Instagram). */
export async function POST(request: Request) {
  const access = await requireAdmin();
  if (access.response) return access.response;
  try {
    const { token, email } = await request.json();
    const value = String(token ?? "").trim();
    const clientEmail = String(email ?? "")
      .trim()
      .toLowerCase();
    if (!emailPattern.test(clientEmail))
      return NextResponse.json(
        { error: "Adresse e-mail invalide." },
        { status: 400 },
      );
    const account = await verifyInstagramToken(value);
    saveAccount({
      instagramUserId: account.id,
      username: account.username,
      token: value,
      clientEmail,
    });
    return NextResponse.json({
      id: account.id,
      username: account.username,
      clientEmail,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Token invalide." },
      { status: 400 },
    );
  }
}
export async function PATCH(request: Request) {
  const { id, email } = await request.json();
  const access = await requireAccount(String(id));
  if (access.response) return access.response;
  const clientEmail = String(email ?? "")
    .trim()
    .toLowerCase();
  if (!emailPattern.test(clientEmail))
    return NextResponse.json(
      { error: "Adresse e-mail invalide." },
      { status: 400 },
    );
  updateAccountEmail(String(id), clientEmail);
  return NextResponse.json({ ok: true });
}
export async function DELETE(request: Request) {
  const { id } = await request.json();
  const access = await requireAccount(String(id));
  if (access.response) return access.response;
  purgeAccount(String(id));
  return NextResponse.json({ ok: true });
}
