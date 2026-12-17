import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/access";
import { createReviewerAccess, deleteReviewerAccess, reviewerAccess } from "@/lib/auth/reviewer";

/** Whether a Meta reviewer access exists (agency only). */
export async function GET() {
  const access = await requireAdmin();
  if (access.response) return access.response;
  return NextResponse.json({ access: reviewerAccess() });
}

/** Creates the access, or replaces it: the new password is returned this once only. */
export async function POST() {
  const access = await requireAdmin();
  if (access.response) return access.response;
  return NextResponse.json(createReviewerAccess());
}

/** Deletes the access and signs the reviewers out. Their test accounts stay until deleted. */
export async function DELETE() {
  const access = await requireAdmin();
  if (access.response) return access.response;
  deleteReviewerAccess();
  return NextResponse.json({ ok: true });
}
