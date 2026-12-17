import { NextResponse } from "next/server";
import { isReviewerAccount, listAccounts } from "@/lib/accounts/store";
import { getRole, type Role } from "./session";

/** 401 brings the browser back to the login screen; 403 only refuses this action. */
export const unauthorized = () => NextResponse.json({ error: "Votre session a expiré : reconnectez-vous." }, { status: 401 });
export const forbidden = () => NextResponse.json({ error: "Action non disponible avec l’accès examinateur." }, { status: 403 });
const notFound = () => NextResponse.json({ error: "Compte introuvable." }, { status: 404 });

type Allowed = { role: Role; response?: never };
type Refused = { role?: never; response: NextResponse };

/** Agency only. A reviewer gets 403, so a page that tries it stays open. */
export async function requireAdmin(): Promise<Allowed | Refused> {
  const role = await getRole();
  if (!role) return { response: unauthorized() };
  return role === "admin" ? { role } : { response: forbidden() };
}

/** Any signed-in user. */
export async function requireSession(): Promise<Allowed | Refused> {
  const role = await getRole();
  return role ? { role } : { response: unauthorized() };
}

/**
 * Whether the account can be read or changed: always for the agency, only the accounts it
 * connected itself for a reviewer. Unknown and hidden accounts look the same (404).
 */
export async function requireAccount(accountId: string): Promise<Allowed | Refused> {
  const role = await getRole();
  if (!role) return { response: unauthorized() };
  const reviewer = isReviewerAccount(accountId);
  if (reviewer === null || (role === "reviewer" && !reviewer)) return { response: notFound() };
  return { role };
}

/** The accounts this role may see. */
export function visibleAccounts(role: Role) {
  const accounts = listAccounts();
  return role === "admin" ? accounts : accounts.filter((account) => account.reviewer);
}
