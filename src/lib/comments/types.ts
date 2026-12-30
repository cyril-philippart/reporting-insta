/** The comment inbox, shared by the server and the page (no server code here). */

export type InboxComment = {
  id: string;
  text: string;
  username: string;
  timestamp: string;
  likeCount: number | null;
  hidden: boolean;
  /** Written by the account itself (its replies). */
  own: boolean;
  replies: InboxComment[];
};

export type InboxPost = {
  id: string;
  caption: string | null;
  permalink: string;
  imageUrl: string | null;
  type: "Publication" | "Carrousel" | "Reel";
  publishedAt: string;
  commentsCount: number;
  /** Comments of others and of the account, newest first, with their replies oldest first. */
  comments: InboxComment[];
};

export type CommentInbox = {
  username: string;
  posts: InboxPost[];
  fetchedAt: string;
};

export const REPLY_MAX_LENGTH = 2200;

/** Without a first visit of the page, comments of the last 7 days count as new. */
const FIRST_VISIT_WINDOW_MS = 7 * 86_400_000;

export function isNew(comment: Pick<InboxComment, "own" | "timestamp">, seenAt: string | null, fetchedAt: string) {
  if (comment.own) return false;
  const since = seenAt ? Date.parse(seenAt) : Date.parse(fetchedAt) - FIRST_VISIT_WINDOW_MS;
  return Date.parse(comment.timestamp) > since;
}

/** A comment of someone else that the account has not replied to. */
export function isUnanswered(comment: InboxComment) {
  return !comment.own && !comment.replies.some((reply) => reply.own);
}

export function unreadCount(inbox: CommentInbox, seenAt: string | null) {
  return inbox.posts
    .flatMap((post) => post.comments.flatMap((comment) => [comment, ...comment.replies]))
    .filter((comment) => isNew(comment, seenAt, inbox.fetchedAt)).length;
}

/** The newest comment of others, what "seen" moves up to. */
export function latestTimestamp(inbox: CommentInbox): string | null {
  const times = inbox.posts
    .flatMap((post) => post.comments.flatMap((comment) => [comment, ...comment.replies]))
    .filter((comment) => !comment.own)
    .map((comment) => comment.timestamp)
    .sort();
  return times.at(-1) ?? null;
}
