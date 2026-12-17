import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { isReviewerPassword, reviewerAccessVersion } from "./reviewer";

/**
 * admin: the agency, everything. reviewer: Meta's App Review team, limited to the Instagram
 * accounts it connected itself (see lib/auth/access).
 */
export type Role = "admin" | "reviewer";

const COOKIE = "cynes_session";

function secret() {
  return process.env.CYNES_ADMIN_PASSWORD ?? "";
}

/** Signed with the admin password: changing it ends every session. */
function signature(role: Role) {
  if (role === "admin") return createHmac("sha256", secret()).update("cynes-admin").digest("hex");
  // Tied to the current reviewer access: deleting or recreating it ends the reviewers' sessions.
  const version = reviewerAccessVersion();
  return version ? createHmac("sha256", secret()).update(`cynes-reviewer:${version}`).digest("hex") : null;
}

function matches(value: string, expected: string | null) {
  return Boolean(expected) && value.length === expected!.length && timingSafeEqual(Buffer.from(value), Buffer.from(expected!));
}

export async function getRole(): Promise<Role | null> {
  const value = (await cookies()).get(COOKIE)?.value;
  if (!value || !secret()) return null;
  if (matches(value, signature("admin"))) return "admin";
  if (matches(value, signature("reviewer"))) return "reviewer";
  return null;
}

/** Full access only. Routes open to the reviewers use getRole() and lib/auth/access instead. */
export async function isAuthenticated() {
  return (await getRole()) === "admin";
}

export async function createSession(role: Role) {
  const value = signature(role);
  if (!value) throw new Error("Accès examinateur introuvable.");
  (await cookies()).set(COOKIE, value, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 12,
  });
}

export async function clearSession() {
  (await cookies()).delete(COOKIE);
}

/** Which role a password opens, if any. */
export function passwordRole(value: string): Role | null {
  const expected = secret();
  if (expected && value.length === expected.length && timingSafeEqual(Buffer.from(value), Buffer.from(expected))) return "admin";
  if (isReviewerPassword(value)) return "reviewer";
  return null;
}

/** Signs a short value kept in a cookie (e.g. the Instagram connection's state and role). */
export function seal(value: string) {
  return `${Buffer.from(value).toString("base64url")}.${createHmac("sha256", secret()).update(`cynes-seal:${value}`).digest("hex")}`;
}

/** The sealed value, or null if it was altered. */
export function unseal(sealed: string): string | null {
  const dot = sealed.lastIndexOf(".");
  if (dot < 0 || !secret()) return null;
  const value = Buffer.from(sealed.slice(0, dot), "base64url").toString();
  return matches(sealed, seal(value)) ? value : null;
}
