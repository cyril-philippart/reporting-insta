import { randomUUID } from "node:crypto";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { PlannedMedia, PlannedPost, PostFormat, PostStatus } from "./types";

/**
 * Editorial calendar: posts planned for an account, their pictures and videos, and where they
 * stand (draft → waiting for the client → approved → published). Media files live next to the
 * database, in data/media, so the server can later hand them to Meta for publishing.
 */

export { POST_FORMATS, POST_STATUSES } from "./types";
export type { MediaKind, PlannedMedia, PlannedPost, PostFormat, PostStatus } from "./types";

export type PostInput = {
  accountId: string;
  format: PostFormat;
  caption: string;
  hashtags: string;
  notes: string;
  scheduledAt: string;
  status: PostStatus;
  /** Media already uploaded, in display order. */
  mediaIds: string[];
};

export function mediaDirectory() {
  const directory = join(process.cwd(), "data", "media");
  mkdirSync(directory, { recursive: true });
  return directory;
}

export function mediaPath(media: { id: string; mime: string }) {
  return join(mediaDirectory(), `${media.id}.${EXTENSIONS[media.mime] ?? "bin"}`);
}

export const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "video/mp4": "mp4",
  "video/quicktime": "mov",
};

let database: DatabaseSync | null = null;

function db() {
  if (database) return database;
  const directory = join(process.cwd(), "data");
  mkdirSync(directory, { recursive: true });
  database = new DatabaseSync(join(directory, "cynes-reporting.sqlite"));
  database.exec(`CREATE TABLE IF NOT EXISTS planned_posts (
    id TEXT PRIMARY KEY, account_id TEXT NOT NULL, format TEXT NOT NULL, caption TEXT NOT NULL DEFAULT '',
    hashtags TEXT NOT NULL DEFAULT '', scheduled_at TEXT NOT NULL, status TEXT NOT NULL,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  )`);
  database.exec("CREATE INDEX IF NOT EXISTS planned_posts_schedule ON planned_posts (scheduled_at)");
  const columns = database.prepare("PRAGMA table_info(planned_posts)").all() as Array<{ name: string }>;
  if (!columns.some((column) => column.name === "notes")) database.exec("ALTER TABLE planned_posts ADD COLUMN notes TEXT NOT NULL DEFAULT ''");
  // Uploaded before the post is saved: post_id stays empty until then, and orphans are cleaned up.
  database.exec(`CREATE TABLE IF NOT EXISTS planned_media (
    id TEXT PRIMARY KEY, post_id TEXT, position INTEGER NOT NULL DEFAULT 0, kind TEXT NOT NULL,
    mime TEXT NOT NULL, name TEXT NOT NULL, size INTEGER NOT NULL, created_at TEXT NOT NULL
  )`);
  return database;
}

type PostRow = Omit<PlannedPost, "media">;
type MediaRow = PlannedMedia & { postId: string | null };

const POST_COLUMNS = `id, account_id AS accountId, format, caption, hashtags, notes, scheduled_at AS scheduledAt,
  status, created_at AS createdAt, updated_at AS updatedAt`;
const MEDIA_COLUMNS = "id, post_id AS postId, kind, mime, name, size";

function withMedia(rows: PostRow[]): PlannedPost[] {
  if (!rows.length) return [];
  const media = db()
    .prepare(`SELECT ${MEDIA_COLUMNS} FROM planned_media WHERE post_id IN (${rows.map(() => "?").join(",")}) ORDER BY position`)
    .all(...rows.map((row) => row.id)) as MediaRow[];
  return rows.map((row) => ({
    ...row,
    media: media.filter((item) => item.postId === row.id).map(({ id, kind, mime, name, size }) => ({ id, kind, mime, name, size })),
  }));
}

/** Posts planned between two ISO instants, for one account or all of them. */
export function listPlannedPosts(from: string, to: string, accountId?: string): PlannedPost[] {
  const rows = accountId
    ? db().prepare(`SELECT ${POST_COLUMNS} FROM planned_posts WHERE account_id=? AND scheduled_at>=? AND scheduled_at<? ORDER BY scheduled_at`).all(accountId, from, to)
    : db().prepare(`SELECT ${POST_COLUMNS} FROM planned_posts WHERE scheduled_at>=? AND scheduled_at<? ORDER BY scheduled_at`).all(from, to);
  return withMedia(rows as PostRow[]);
}

export function getPlannedPost(id: string): PlannedPost | null {
  const row = db().prepare(`SELECT ${POST_COLUMNS} FROM planned_posts WHERE id=?`).get(id) as PostRow | undefined;
  return row ? withMedia([row])[0] : null;
}

export function getMedia(id: string): (PlannedMedia & { postId: string | null }) | null {
  return (db().prepare(`SELECT ${MEDIA_COLUMNS} FROM planned_media WHERE id=?`).get(id) as MediaRow | undefined) ?? null;
}

/** Records a file already written to mediaPath(): it belongs to no post until one is saved with it. */
export function addMedia(media: Omit<PlannedMedia, "id">): PlannedMedia {
  const item = { id: randomUUID(), ...media };
  db()
    .prepare("INSERT INTO planned_media (id, post_id, position, kind, mime, name, size, created_at) VALUES (?, NULL, 0, ?, ?, ?, ?, ?)")
    .run(item.id, item.kind, item.mime, item.name, item.size, new Date().toISOString());
  return item;
}

function removeMediaRows(rows: Array<{ id: string; mime: string }>) {
  for (const row of rows) {
    rmSync(mediaPath(row), { force: true });
    db().prepare("DELETE FROM planned_media WHERE id=?").run(row.id);
  }
}

/** Uploads never attached to a post (editor closed without saving), after a day. */
export function cleanOrphanMedia() {
  const limit = new Date(Date.now() - 86_400_000).toISOString();
  removeMediaRows(db().prepare("SELECT id, mime FROM planned_media WHERE post_id IS NULL AND created_at<?").all(limit) as Array<{ id: string; mime: string }>);
}

/**
 * Creates (no id) or updates a post and sets its media in the given order. Media dropped from
 * the post are deleted; media of another post are refused.
 */
export function savePlannedPost(input: PostInput, id?: string): PlannedPost {
  const now = new Date().toISOString();
  const postId = id ?? randomUUID();
  const current = id ? getPlannedPost(id) : null;
  if (id && !current) throw new Error("Post introuvable.");
  for (const mediaId of input.mediaIds) {
    const media = getMedia(mediaId);
    if (!media || (media.postId && media.postId !== postId)) throw new Error("Un des visuels est introuvable : ajoutez-le à nouveau.");
  }
  db().exec("BEGIN");
  try {
    if (current)
      db()
        .prepare("UPDATE planned_posts SET account_id=?, format=?, caption=?, hashtags=?, notes=?, scheduled_at=?, status=?, updated_at=? WHERE id=?")
        .run(input.accountId, input.format, input.caption, input.hashtags, input.notes, input.scheduledAt, input.status, now, postId);
    else
      db()
        .prepare("INSERT INTO planned_posts (id, account_id, format, caption, hashtags, notes, scheduled_at, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .run(postId, input.accountId, input.format, input.caption, input.hashtags, input.notes, input.scheduledAt, input.status, now, now);
    input.mediaIds.forEach((mediaId, position) =>
      db().prepare("UPDATE planned_media SET post_id=?, position=? WHERE id=?").run(postId, position, mediaId),
    );
    db().exec("COMMIT");
  } catch (error) {
    db().exec("ROLLBACK");
    throw error;
  }
  if (current) removeMediaRows(current.media.filter((media) => !input.mediaIds.includes(media.id)));
  return getPlannedPost(postId)!;
}

/** Moves a post to another day or time (drag and drop in the calendar). */
export function reschedulePlannedPost(id: string, scheduledAt: string) {
  db().prepare("UPDATE planned_posts SET scheduled_at=?, updated_at=? WHERE id=?").run(scheduledAt, new Date().toISOString(), id);
  return getPlannedPost(id);
}

export function deletePlannedPost(id: string) {
  const post = getPlannedPost(id);
  if (!post) return;
  removeMediaRows(post.media);
  db().prepare("DELETE FROM planned_posts WHERE id=?").run(id);
}

/** Everything planned for an account, files included (account deleted). */
export function deleteAccountPlannedPosts(accountId: string) {
  const ids = db().prepare("SELECT id FROM planned_posts WHERE account_id=?").all(accountId) as Array<{ id: string }>;
  for (const { id } of ids) deletePlannedPost(id);
}
