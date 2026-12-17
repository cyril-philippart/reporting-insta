import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

export type InstagramAccount = {
  id: string;
  instagramUserId: string;
  username: string;
  clientEmail: string | null;
  active: boolean;
  /** Connected with the Meta reviewers' access: only these are visible to them. */
  reviewer: boolean;
};
let database: DatabaseSync | null = null;
function db() {
  if (database) return database;
  const directory = join(process.cwd(), "data");
  mkdirSync(directory, { recursive: true });
  database = new DatabaseSync(join(directory, "cynes-reporting.sqlite"));
  database.exec(
    `CREATE TABLE IF NOT EXISTS instagram_accounts (id TEXT PRIMARY KEY, instagram_user_id TEXT UNIQUE NOT NULL, username TEXT NOT NULL, encrypted_token TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  );
  const columns = database
    .prepare("PRAGMA table_info(instagram_accounts)")
    .all() as Array<{ name: string }>;
  if (!columns.some((column) => column.name === "client_email"))
    database.exec(
      "ALTER TABLE instagram_accounts ADD COLUMN client_email TEXT",
    );
  // Token lifecycle: last refresh, expiry announced by Meta, and a pending in-app notice.
  for (const [name, type] of [
    ["token_refreshed_at", "TEXT"],
    ["token_expires_at", "TEXT"],
    ["token_refresh_notice", "INTEGER NOT NULL DEFAULT 0"],
    ["reviewer", "INTEGER NOT NULL DEFAULT 0"],
  ] as const)
    if (!columns.some((column) => column.name === name))
      database.exec(`ALTER TABLE instagram_accounts ADD COLUMN ${name} ${type}`);
  return database;
}
function key() {
  const secret = process.env.CYNES_ENCRYPTION_KEY;
  if (!secret || secret.length < 32)
    throw new Error(
      "CYNES_ENCRYPTION_KEY doit contenir au moins 32 caractères.",
    );
  return createHash("sha256").update(secret).digest();
}
function encrypt(value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const encrypted = Buffer.concat([
    cipher.update(value, "utf8"),
    cipher.final(),
  ]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64");
}
function decrypt(value: string) {
  const payload = Buffer.from(value, "base64");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    key(),
    payload.subarray(0, 12),
  );
  decipher.setAuthTag(payload.subarray(12, 28));
  return Buffer.concat([
    decipher.update(payload.subarray(28)),
    decipher.final(),
  ]).toString("utf8");
}
export function listAccounts(): InstagramAccount[] {
  return db()
    .prepare(
      "SELECT id, instagram_user_id AS instagramUserId, username, client_email AS clientEmail, active, reviewer FROM instagram_accounts ORDER BY username",
    )
    .all()
    .map((row) => ({
      ...(row as InstagramAccount),
      active: Boolean((row as { active: number }).active),
      reviewer: Boolean((row as { reviewer: number }).reviewer),
    }));
}
export function saveAccount(input: {
  instagramUserId: string;
  username: string;
  token: string;
  clientEmail: string;
  /** Only used when the account is new: an existing account keeps its flag. */
  reviewer?: boolean;
}) {
  const id = input.instagramUserId;
  const now = new Date().toISOString();
  db()
    .prepare(
      `INSERT INTO instagram_accounts (id,instagram_user_id,username,encrypted_token,client_email,active,created_at,updated_at,reviewer) VALUES (?,?,?,?,?,1,?,?,?) ON CONFLICT(instagram_user_id) DO UPDATE SET username=excluded.username, encrypted_token=excluded.encrypted_token, client_email=excluded.client_email, active=1, updated_at=excluded.updated_at, token_refreshed_at=NULL, token_expires_at=NULL, token_refresh_notice=0`,
    )
    .run(
      id,
      input.instagramUserId,
      input.username,
      encrypt(input.token),
      input.clientEmail,
      now,
      now,
      input.reviewer ? 1 : 0,
    );
  return id;
}
/** null when the account does not exist. */
export function isReviewerAccount(id: string): boolean | null {
  const row = db().prepare("SELECT reviewer FROM instagram_accounts WHERE id=?").get(id) as { reviewer: number } | undefined;
  return row ? Boolean(row.reviewer) : null;
}
export function updateAccountEmail(id: string, clientEmail: string) {
  db()
    .prepare(
      "UPDATE instagram_accounts SET client_email=?, updated_at=? WHERE id=?",
    )
    .run(clientEmail, new Date().toISOString(), id);
}
export function getAccountToken(id: string) {
  const row = db()
    .prepare(
      "SELECT encrypted_token FROM instagram_accounts WHERE id=? AND active=1",
    )
    .all(id)[0] as { encrypted_token: string } | undefined;
  return row ? decrypt(row.encrypted_token) : null;
}
export function deleteAccount(id: string) {
  db().prepare("DELETE FROM instagram_accounts WHERE id=?").run(id);
}

export type TokenRefreshCandidate = {
  id: string;
  username: string;
  token: string;
  /** Last time the stored token was obtained: refresh date, or when it was pasted in. */
  issuedAt: string;
};
export function listTokenRefreshCandidates(): TokenRefreshCandidate[] {
  return (
    db()
      .prepare(
        "SELECT id, username, encrypted_token, COALESCE(token_refreshed_at, updated_at) AS issuedAt FROM instagram_accounts WHERE active=1",
      )
      .all() as Array<{ id: string; username: string; encrypted_token: string; issuedAt: string }>
  ).map((row) => ({
    id: row.id,
    username: row.username,
    token: decrypt(row.encrypted_token),
    issuedAt: row.issuedAt,
  }));
}
/** Active accounts watched by the alerts, with the token expiry Meta announced at the last renewal. */
export function listMonitoredAccounts(): Array<{ id: string; username: string; tokenExpiresAt: string | null }> {
  return db()
    .prepare(
      "SELECT id, username, token_expires_at AS tokenExpiresAt FROM instagram_accounts WHERE active=1 ORDER BY username",
    )
    .all() as Array<{ id: string; username: string; tokenExpiresAt: string | null }>;
}
/** Sets the announced token expiry without renewing anything (demonstration accounts). */
export function setTokenExpiry(id: string, expiresAt: string | null) {
  db().prepare("UPDATE instagram_accounts SET token_expires_at=? WHERE id=?").run(expiresAt, id);
}
export function recordTokenRefresh(id: string, token: string, expiresAt: string) {
  const now = new Date().toISOString();
  db()
    .prepare(
      "UPDATE instagram_accounts SET encrypted_token=?, token_refreshed_at=?, token_expires_at=?, token_refresh_notice=1 WHERE id=?",
    )
    .run(encrypt(token), now, expiresAt, id);
}
export type TokenRefreshNotice = {
  id: string;
  username: string;
  refreshedAt: string;
  expiresAt: string | null;
};
export function listTokenRefreshNotices(): TokenRefreshNotice[] {
  return db()
    .prepare(
      "SELECT id, username, token_refreshed_at AS refreshedAt, token_expires_at AS expiresAt FROM instagram_accounts WHERE token_refresh_notice=1 AND token_refreshed_at IS NOT NULL ORDER BY username",
    )
    .all() as TokenRefreshNotice[];
}
export function acknowledgeTokenRefreshNotices(ids: string[]) {
  const statement = db().prepare(
    "UPDATE instagram_accounts SET token_refresh_notice=0 WHERE id=?",
  );
  for (const id of ids) statement.run(id);
}
