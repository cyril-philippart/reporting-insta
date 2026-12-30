import { graphRequest, InstagramApiError, withAccountToken } from "@/lib/instagram/client";
import { demoMonitoringSnapshot, isDemoAccount } from "@/lib/demo/accounts";
import { listAccounts } from "@/lib/accounts/store";
import type { CommentInbox, InboxComment, InboxPost } from "./types";

/**
 * The comment inbox of an account, read from Instagram (instagram_business_manage_comments):
 * comments of its latest posts with their replies, and replying, hiding or deleting one.
 */

/** Posts looked at, newest first, and how many of them (with comments) are read. */
const MEDIA_LIMIT = 30;
const POSTS_WITH_COMMENTS = 20;
const PAGE_SIZE = 50;
const MAX_PAGES = 4;
const CACHE_MS = 3 * 60_000;

export const PERMISSION_MESSAGE =
  "Les commentaires de ce compte ne sont pas encore accessibles : il a été connecté sans l’autorisation « commentaires ». Une fois cette autorisation validée par Meta, reconnectez-le avec « Se connecter avec Instagram ».";

type MediaItem = {
  id: string;
  caption?: string;
  media_type: "IMAGE" | "VIDEO" | "CAROUSEL_ALBUM";
  media_product_type?: "FEED" | "REELS" | "STORY";
  media_url?: string;
  thumbnail_url?: string;
  permalink: string;
  timestamp: string;
  comments_count?: number;
};

type RawComment = {
  id: string;
  text?: string;
  timestamp: string;
  username?: string;
  like_count?: number;
  hidden?: boolean;
  parent_id?: string;
  from?: { id?: string; username?: string };
  replies?: { data?: RawComment[] };
};

type Page<T> = { data?: T[]; paging?: { next?: string } };

const COMMENT_FIELDS = "id,text,timestamp,username,like_count,hidden,parent_id,from{id,username},replies{id,text,timestamp,username,like_count,hidden,from{id,username}}";

// Route bundles may load this module more than once: the cache is shared.
const state = globalThis as typeof globalThis & { cynesCommentCache?: Map<string, { inbox: CommentInbox; at: number }> };
const cache = (state.cynesCommentCache ??= new Map());

/** Instagram's "2026-12-28T17:01:48+0000" as a standard ISO date. */
export function isoTime(value: string) {
  const time = Date.parse(value.replace(/([+-]\d{2})(\d{2})$/, "$1:$2"));
  return Number.isNaN(time) ? value : new Date(time).toISOString();
}

function postType(item: Pick<MediaItem, "media_type" | "media_product_type">): InboxPost["type"] {
  if (item.media_product_type === "REELS") return "Reel";
  return item.media_type === "CAROUSEL_ALBUM" ? "Carrousel" : "Publication";
}

/**
 * Comments come as one list where replies also appear with a parent_id; replies Meta only gives
 * nested under their comment are added from there. Threads newest first, replies oldest first.
 */
export function buildThreads(raw: RawComment[], ownId: string, ownUsername: string): InboxComment[] {
  const toComment = (item: RawComment): InboxComment => {
    const username = item.from?.username ?? item.username ?? "";
    return {
      id: item.id,
      text: item.text ?? "",
      username,
      timestamp: isoTime(item.timestamp),
      likeCount: typeof item.like_count === "number" ? item.like_count : null,
      hidden: item.hidden === true,
      own: item.from?.id ? item.from.id === ownId : username === ownUsername,
      replies: [],
    };
  };
  const tops = raw.filter((item) => !item.parent_id);
  const replies = new Map<string, RawComment[]>();
  for (const item of raw.filter((entry) => entry.parent_id)) replies.set(item.parent_id!, [...(replies.get(item.parent_id!) ?? []), item]);
  return tops
    .map((top) => {
      const listed = replies.get(top.id) ?? [];
      const known = new Set(listed.map((reply) => reply.id));
      const nested = (top.replies?.data ?? []).filter((reply) => !known.has(reply.id));
      return {
        ...toComment(top),
        replies: [...listed, ...nested].map(toComment).sort((a, b) => a.timestamp.localeCompare(b.timestamp)),
      };
    })
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

async function readComments(mediaId: string): Promise<RawComment[]> {
  const all: RawComment[] = [];
  let page = await graphRequest<Page<RawComment>>(`/${encodeURIComponent(mediaId)}/comments`, { fields: COMMENT_FIELDS, limit: String(PAGE_SIZE) });
  for (let count = 1; ; count += 1) {
    all.push(...(page.data ?? []));
    if (!page.paging?.next || count >= MAX_PAGES) return all;
    page = await graphRequest<Page<RawComment>>(page.paging.next, {});
  }
}

async function fetchInbox(): Promise<CommentInbox> {
  const fields = "id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp,comments_count";
  const [me, media] = await Promise.all([
    graphRequest<{ user_id?: string | number; username: string }>("/me", { fields: "user_id,username" }),
    graphRequest<Page<MediaItem>>("/me/media", { fields, limit: String(MEDIA_LIMIT) }),
  ]);
  const items = (media.data ?? []).filter((item) => item.media_product_type !== "STORY" && (item.comments_count ?? 0) > 0).slice(0, POSTS_WITH_COMMENTS);
  const posts: InboxPost[] = [];
  // Three posts at a time, to stay gentle with Meta's rate limit.
  for (let index = 0; index < items.length; index += 3) {
    const batch = items.slice(index, index + 3);
    const comments = await Promise.all(batch.map((item) => readComments(item.id)));
    batch.forEach((item, position) =>
      posts.push({
        id: item.id,
        caption: item.caption ?? null,
        permalink: item.permalink,
        imageUrl: item.thumbnail_url ?? item.media_url ?? null,
        type: postType(item),
        publishedAt: isoTime(item.timestamp),
        commentsCount: item.comments_count ?? 0,
        comments: buildThreads(comments[position], String(me.user_id ?? ""), me.username),
      }),
    );
  }
  return { username: me.username, posts, fetchedAt: new Date().toISOString() };
}

export async function getCommentInbox(accountId: string, fresh = false): Promise<CommentInbox> {
  const cached = cache.get(accountId);
  if (!fresh && cached && Date.now() - cached.at < CACHE_MS) return cached.inbox;
  const inbox = isDemoAccount(accountId) ? demoInbox(accountId) : await withAccountToken(accountId, fetchInbox);
  cache.set(accountId, { inbox, at: Date.now() });
  return inbox;
}

export type CommentAction = { kind: "reply"; message: string } | { kind: "hide" } | { kind: "unhide" } | { kind: "delete" };

const ACTION_FAILED: Record<CommentAction["kind"], string> = {
  reply: "Instagram n’a pas publié la réponse. Réessayez dans un instant.",
  hide: "Instagram n’a pas masqué ce commentaire. Réessayez dans un instant.",
  unhide: "Instagram n’a pas réaffiché ce commentaire. Réessayez dans un instant.",
  delete: "Instagram n’a pas supprimé ce commentaire. Il a peut-être déjà été supprimé : actualisez la page.",
};

/** Replies to, hides, shows again or deletes a comment on one of the account's posts. Never retried, so a reply is not posted twice. */
export async function actOnComment(accountId: string, commentId: string, action: CommentAction): Promise<void> {
  cache.delete(accountId);
  if (isDemoAccount(accountId)) return demoAct(accountId, commentId, action);
  const path = `/${encodeURIComponent(commentId)}`;
  try {
    await withAccountToken(accountId, () => {
      if (action.kind === "reply") return graphRequest(`${path}/replies`, { message: action.message }, 1, "POST");
      if (action.kind === "delete") return graphRequest(path, {}, 1, "DELETE");
      return graphRequest(path, { hide: String(action.kind === "hide") }, 1, "POST");
    });
  } catch (error) {
    if (error instanceof InstagramApiError && (error.status === 401 || error.reason === "permission" || error.status === 429)) throw error;
    throw new InstagramApiError(502, ACTION_FAILED[action.kind]);
  }
}

// Demonstration accounts: a few made-up comments, changed in memory only.
const demoState = globalThis as typeof globalThis & { cynesDemoComments?: Map<string, CommentInbox> };
const demoInboxes = (demoState.cynesDemoComments ??= new Map());

const DEMO_COMMENTS = [
  ["lea.martin", "Trop beau ! C’est ouvert le dimanche ?"],
  ["julien_photo", "La lumière est superbe sur cette photo 👏"],
  ["marie.dlc", "On vient ce week-end avec les enfants, il faut réserver ?"],
  ["sam_bzh", "Toujours au top 🔥"],
  ["claire.voyage", "Vous livrez à domicile ?"],
  ["nico.l", "Le meilleur du quartier, sans hésiter."],
] as const;

function demoInbox(accountId: string): CommentInbox {
  const existing = demoInboxes.get(accountId);
  if (existing) return { ...existing, fetchedAt: new Date().toISOString() };
  const username = listAccounts().find((account) => account.id === accountId)?.username ?? "demo";
  const now = Date.now();
  const posts = demoMonitoringSnapshot(accountId).posts.slice(0, 4).map((post, postIndex): InboxPost => {
    const comments = DEMO_COMMENTS.slice(postIndex, postIndex + 3).map(([author, text], index): InboxComment => {
      const timestamp = new Date(now - (postIndex * 3 + index + 1) * 5 * 3_600_000).toISOString();
      const answered = (postIndex + index) % 3 === 2;
      return {
        id: `demo-${accountId}-${postIndex}-${index}`,
        text,
        username: author,
        timestamp,
        likeCount: index,
        hidden: false,
        own: false,
        replies: answered
          ? [{ id: `demo-${accountId}-${postIndex}-${index}-r`, text: "Merci beaucoup ! 🙏", username, timestamp: new Date(Date.parse(timestamp) + 3_600_000).toISOString(), likeCount: 0, hidden: false, own: true, replies: [] }]
          : [],
      };
    });
    return { id: post.id, caption: post.caption, permalink: post.permalink, imageUrl: post.imageUrl, type: post.type, publishedAt: post.publishedAt, commentsCount: comments.length, comments };
  });
  const inbox = { username, posts, fetchedAt: new Date().toISOString() };
  demoInboxes.set(accountId, inbox);
  return inbox;
}

function demoAct(accountId: string, commentId: string, action: CommentAction) {
  const inbox = demoInbox(accountId);
  const update = (comments: InboxComment[]): InboxComment[] =>
    comments.flatMap((comment) => {
      if (comment.id !== commentId) return [{ ...comment, replies: update(comment.replies) }];
      if (action.kind === "delete") return [];
      if (action.kind === "reply")
        return [{ ...comment, replies: [...comment.replies, { id: `${commentId}-${Date.now()}`, text: action.message, username: inbox.username, timestamp: new Date().toISOString(), likeCount: 0, hidden: false, own: true, replies: [] }] }];
      return [{ ...comment, hidden: action.kind === "hide" }];
    });
  demoInboxes.set(accountId, { ...inbox, posts: inbox.posts.map((post) => ({ ...post, comments: update(post.comments) })) });
}
