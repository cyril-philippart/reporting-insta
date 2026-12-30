import { NextResponse } from "next/server";
import { requireAccount } from "@/lib/auth/access";
import { InstagramApiError } from "@/lib/instagram/client";
import { actOnComment, getCommentInbox, PERMISSION_MESSAGE, type CommentAction } from "@/lib/comments/service";
import { getCommentsSeenAt, markCommentsSeen } from "@/lib/comments/store";
import { REPLY_MAX_LENGTH, unreadCount } from "@/lib/comments/types";

/** Open to Meta's reviewers too: the comment inbox is what the comments permission is asked for. */

function failure(error: unknown) {
  if (error instanceof InstagramApiError) {
    if (error.reason === "permission") return NextResponse.json({ error: PERMISSION_MESSAGE, code: "permission" }, { status: 403 });
    return NextResponse.json({ error: error.message }, { status: error.status >= 400 && error.status < 600 ? error.status : 502 });
  }
  console.error("[comments]", error instanceof Error ? error.message : error);
  return NextResponse.json({ error: "Les commentaires n’ont pas pu être chargés. Réessayez dans un instant." }, { status: 502 });
}

/**
 * GET ?accountId= — the comments of the account's latest posts, when they were last seen and how
 * many are new. &summary=1 gives only the count; &fresh=1 skips the 3-minute cache.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const accountId = params.get("accountId") ?? "";
  const access = await requireAccount(accountId);
  if (access.response) return access.response;
  try {
    const inbox = await getCommentInbox(accountId, params.get("fresh") === "1");
    const seenAt = getCommentsSeenAt(accountId);
    const unread = unreadCount(inbox, seenAt);
    return NextResponse.json(params.get("summary") === "1" ? { unread } : { inbox, seenAt, unread });
  } catch (error) {
    return failure(error);
  }
}

const COMMENT_ID = /^[\w-]{1,80}$/;

/**
 * POST { accountId, action: "seen", seenAt } marks the comments up to seenAt as seen.
 * POST { accountId, action: "reply" | "hide" | "unhide" | "delete", commentId, message? } acts on Instagram.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { accountId?: unknown; action?: unknown; commentId?: unknown; message?: unknown; seenAt?: unknown };
  const accountId = typeof body.accountId === "string" ? body.accountId : "";
  const access = await requireAccount(accountId);
  if (access.response) return access.response;

  if (body.action === "seen") {
    if (typeof body.seenAt !== "string" || Number.isNaN(Date.parse(body.seenAt))) return NextResponse.json({ error: "Date invalide." }, { status: 400 });
    // Never later than now: a wrong clock cannot hide future comments.
    const seenAt = new Date(Math.min(Date.parse(body.seenAt), Date.now())).toISOString();
    markCommentsSeen(accountId, seenAt);
    return NextResponse.json({ seenAt: getCommentsSeenAt(accountId) });
  }

  const commentId = typeof body.commentId === "string" ? body.commentId : "";
  if (!COMMENT_ID.test(commentId)) return NextResponse.json({ error: "Commentaire introuvable." }, { status: 400 });
  let action: CommentAction;
  if (body.action === "reply") {
    const message = typeof body.message === "string" ? body.message.trim() : "";
    if (!message) return NextResponse.json({ error: "Écrivez une réponse." }, { status: 400 });
    if (message.length > REPLY_MAX_LENGTH) return NextResponse.json({ error: `La réponse dépasse ${REPLY_MAX_LENGTH} caractères.` }, { status: 400 });
    action = { kind: "reply", message };
  } else if (body.action === "hide" || body.action === "unhide" || body.action === "delete") {
    action = { kind: body.action };
  } else {
    return NextResponse.json({ error: "Action inconnue." }, { status: 400 });
  }
  try {
    await actOnComment(accountId, commentId, action);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return failure(error);
  }
}
