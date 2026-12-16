import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { AlertDraft, AlertKind, AlertTone } from "./rules";
import type { TopContent } from "../reporting/types";

export type StoredAlert = {
  key: string;
  accountId: string;
  username: string;
  kind: AlertKind;
  tone: AlertTone;
  title: string;
  detail: string;
  url: string | null;
  imageUrl: string | null;
  createdAt: string;
  updatedAt: string;
};

let database: DatabaseSync | null = null;

function db() {
  if (database) return database;
  const directory = join(process.cwd(), "data");
  mkdirSync(directory, { recursive: true });
  database = new DatabaseSync(join(directory, "cynes-reporting.sqlite"));
  database.exec(`CREATE TABLE IF NOT EXISTS alerts (
    key TEXT PRIMARY KEY, account_id TEXT NOT NULL, username TEXT NOT NULL, kind TEXT NOT NULL,
    tone TEXT NOT NULL, title TEXT NOT NULL, detail TEXT NOT NULL, url TEXT, image_url TEXT,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL, dismissed_at TEXT, resolved_at TEXT
  )`);
  database.exec("CREATE INDEX IF NOT EXISTS alerts_account ON alerts (account_id)");
  database.exec(`CREATE TABLE IF NOT EXISTS account_snapshots (
    account_id TEXT PRIMARY KEY, data TEXT NOT NULL, checked_at TEXT NOT NULL
  )`);
  database.exec(`CREATE TABLE IF NOT EXISTS alert_scans (
    id INTEGER PRIMARY KEY CHECK (id = 1), started_at TEXT, finished_at TEXT
  )`);
  return database;
}

/**
 * Records what a check of one account found. Alerts found again are refreshed (a dismissed one
 * stays dismissed); alerts of the checked kinds that were not found are resolved.
 */
export function syncAccountAlerts(accountId: string, username: string, drafts: AlertDraft[], checkedKinds: readonly AlertKind[]) {
  const now = new Date().toISOString();
  const upsert = db().prepare(`INSERT INTO alerts
    (key, account_id, username, kind, tone, title, detail, url, image_url, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET username=excluded.username, tone=excluded.tone, title=excluded.title,
    detail=excluded.detail, url=excluded.url, image_url=excluded.image_url, updated_at=excluded.updated_at,
    resolved_at=NULL`);
  for (const alert of drafts)
    upsert.run(alert.key, accountId, username, alert.kind, alert.tone, alert.title, alert.detail, alert.url, alert.imageUrl, now, now);
  const found = new Set(drafts.map((alert) => alert.key));
  const open = db()
    .prepare("SELECT key, kind FROM alerts WHERE account_id = ? AND resolved_at IS NULL")
    .all(accountId) as Array<{ key: string; kind: AlertKind }>;
  const resolve = db().prepare("UPDATE alerts SET resolved_at = ? WHERE key = ?");
  for (const alert of open) if (checkedKinds.includes(alert.kind) && !found.has(alert.key)) resolve.run(now, alert.key);
}

export function listActiveAlerts(): StoredAlert[] {
  return db()
    .prepare(`SELECT key, account_id AS accountId, username, kind, tone, title, detail, url,
      image_url AS imageUrl, created_at AS createdAt, updated_at AS updatedAt
      FROM alerts WHERE dismissed_at IS NULL AND resolved_at IS NULL ORDER BY created_at DESC`)
    .all() as StoredAlert[];
}

export function dismissAlert(key: string) {
  return db().prepare("UPDATE alerts SET dismissed_at = ? WHERE key = ? AND dismissed_at IS NULL").run(new Date().toISOString(), key).changes > 0;
}

/** Alerts of deleted accounts, and alerts closed for two months, are dropped. */
export function pruneAlerts(accountIds: string[]) {
  const cutoff = new Date(Date.now() - 60 * 86_400_000).toISOString();
  db().prepare("DELETE FROM alerts WHERE COALESCE(resolved_at, dismissed_at) < ?").run(cutoff);
  const known = new Set(accountIds);
  const accounts = db().prepare("SELECT DISTINCT account_id AS id FROM alerts").all() as Array<{ id: string }>;
  const remove = db().prepare("DELETE FROM alerts WHERE account_id = ?");
  for (const { id } of accounts) if (!known.has(id)) remove.run(id);
  const snapshots = db().prepare("SELECT account_id AS id FROM account_snapshots").all() as Array<{ id: string }>;
  const removeSnapshot = db().prepare("DELETE FROM account_snapshots WHERE account_id = ?");
  for (const { id } of snapshots) if (!known.has(id)) removeSnapshot.run(id);
}

export function getLastScan(): { startedAt: string | null; finishedAt: string | null } {
  const row = db().prepare("SELECT started_at AS startedAt, finished_at AS finishedAt FROM alert_scans WHERE id = 1").get() as
    | { startedAt: string | null; finishedAt: string | null }
    | undefined;
  return row ?? { startedAt: null, finishedAt: null };
}

export function recordScanStarted() {
  db()
    .prepare("INSERT INTO alert_scans (id, started_at) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET started_at = excluded.started_at")
    .run(new Date().toISOString());
}

export function recordScanFinished() {
  db().prepare("UPDATE alert_scans SET finished_at = ? WHERE id = 1").run(new Date().toISOString());
}

/** What the account overview shows: the figures read at the last check. */
type Compared = { current: number | null; previous: number | null };
export type MonthSummary = {
  start: string;
  end: string;
  previousStart: string;
  previousEnd: string;
  views: Compared;
  reach: Compared;
  interactions: Compared;
  follows: Compared;
};

export type AccountSnapshot = {
  followersCount: number | null;
  views: { current: number | null; previous: number | null };
  reach: { current: number | null; previous: number | null };
  /** Month to date against the same days of the previous month. Absent from older snapshots. */
  month?: MonthSummary;
  /** Latest posts, newest first. Image URLs come from Meta's CDN and expire after a few days. */
  posts: TopContent[];
};

export function saveAccountSnapshot(accountId: string, snapshot: AccountSnapshot) {
  db()
    .prepare(`INSERT INTO account_snapshots (account_id, data, checked_at) VALUES (?, ?, ?)
      ON CONFLICT(account_id) DO UPDATE SET data = excluded.data, checked_at = excluded.checked_at`)
    .run(accountId, JSON.stringify(snapshot), new Date().toISOString());
}

export function getAccountSnapshot(accountId: string): { snapshot: AccountSnapshot; checkedAt: string } | null {
  const row = db().prepare("SELECT data, checked_at AS checkedAt FROM account_snapshots WHERE account_id = ?").get(accountId) as
    | { data: string; checkedAt: string }
    | undefined;
  return row ? { snapshot: JSON.parse(row.data) as AccountSnapshot, checkedAt: row.checkedAt } : null;
}
