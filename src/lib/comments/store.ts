import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

/**
 * When the comments of each account were last looked at, to count the new ones. The comments
 * themselves are not stored: they are read from Instagram each time.
 */

let database: DatabaseSync | null = null;

function db() {
  if (database) return database;
  const directory = join(process.cwd(), "data");
  mkdirSync(directory, { recursive: true });
  database = new DatabaseSync(join(directory, "cynes-reporting.sqlite"));
  database.exec(`CREATE TABLE IF NOT EXISTS comment_reads (
    account_id TEXT PRIMARY KEY, seen_at TEXT NOT NULL
  )`);
  return database;
}

export function getCommentsSeenAt(accountId: string): string | null {
  const row = db().prepare("SELECT seen_at AS seenAt FROM comment_reads WHERE account_id = ?").get(accountId) as { seenAt: string } | undefined;
  return row?.seenAt ?? null;
}

/** Only moves forward: an older page left open does not bring back comments already seen. */
export function markCommentsSeen(accountId: string, seenAt: string) {
  db()
    .prepare(`INSERT INTO comment_reads (account_id, seen_at) VALUES (?, ?)
      ON CONFLICT(account_id) DO UPDATE SET seen_at = MAX(seen_at, excluded.seen_at)`)
    .run(accountId, seenAt);
}

export function deleteAccountCommentReads(accountId: string) {
  db().prepare("DELETE FROM comment_reads WHERE account_id = ?").run(accountId);
}
