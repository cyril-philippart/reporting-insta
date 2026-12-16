import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { ReportData } from "../reporting/types";

/**
 * One row per account and month: the report prepared for the client, its analysis,
 * and the delivery state. The report is stored so the PDF sent is the one reviewed.
 */
export type CampaignStatus = "preparing" | "ready" | "error" | "sending" | "sent";

export type CampaignItem = {
  accountId: string;
  username: string;
  recipient: string | null;
  status: CampaignStatus;
  analysis: string;
  /** Error when status is "error"; otherwise a warning to look at before sending. */
  issue: string | null;
  preparedAt: string | null;
  sentAt: string | null;
  sentTo: string | null;
  /** E-mail subject and body; null means the default text. */
  subject: string | null;
  message: string | null;
};

let database: DatabaseSync | null = null;

function db() {
  if (database) return database;
  const directory = join(process.cwd(), "data");
  mkdirSync(directory, { recursive: true });
  database = new DatabaseSync(join(directory, "cynes-reporting.sqlite"));
  database.exec(`CREATE TABLE IF NOT EXISTS campaign_reports (
    month TEXT NOT NULL, account_id TEXT NOT NULL, username TEXT NOT NULL, recipient TEXT,
    status TEXT NOT NULL, report_json TEXT, analysis TEXT NOT NULL DEFAULT '', issue TEXT,
    prepared_at TEXT, sent_at TEXT, sent_to TEXT, updated_at TEXT NOT NULL,
    PRIMARY KEY (month, account_id)
  )`);
  // Automatic monthly preparation: started, then done (notification sent or nothing to do).
  database.exec(`CREATE TABLE IF NOT EXISTS campaign_runs (
    month TEXT PRIMARY KEY, started_at TEXT NOT NULL, done_at TEXT
  )`);
  const columns = database.prepare("PRAGMA table_info(campaign_reports)").all() as Array<{ name: string }>;
  for (const name of ["subject", "message"])
    if (!columns.some((column) => column.name === name))
      database.exec(`ALTER TABLE campaign_reports ADD COLUMN ${name} TEXT`);
  return database;
}

const ITEM_COLUMNS = `account_id AS accountId, username, recipient, status, analysis, issue,
  prepared_at AS preparedAt, sent_at AS sentAt, sent_to AS sentTo, subject, message`;

export function listCampaignItems(month: string): CampaignItem[] {
  return db()
    .prepare(`SELECT ${ITEM_COLUMNS} FROM campaign_reports WHERE month=? ORDER BY username`)
    .all(month) as CampaignItem[];
}

export function getCampaignItem(month: string, accountId: string) {
  const row = db()
    .prepare(`SELECT ${ITEM_COLUMNS}, report_json AS reportJson FROM campaign_reports WHERE month=? AND account_id=?`)
    .get(month, accountId) as (CampaignItem & { reportJson: string | null }) | undefined;
  if (!row) return null;
  const { reportJson, ...item } = row;
  return { ...item, report: reportJson ? (JSON.parse(reportJson) as ReportData) : null };
}

export type CampaignMonthSummary = { month: string; total: number; sent: number };

export function listCampaignMonths(): CampaignMonthSummary[] {
  return db()
    .prepare(`SELECT month, COUNT(*) AS total, SUM(status='sent') AS sent FROM campaign_reports GROUP BY month ORDER BY month DESC`)
    .all() as CampaignMonthSummary[];
}

/** Starts (or restarts) the preparation of an account's report. Sent reports are never touched. */
export function markPreparing(month: string, account: { id: string; username: string; clientEmail: string | null }) {
  const now = new Date().toISOString();
  db()
    .prepare(`INSERT INTO campaign_reports (month, account_id, username, recipient, status, updated_at)
      VALUES (?, ?, ?, ?, 'preparing', ?)
      ON CONFLICT(month, account_id) DO UPDATE SET username=excluded.username, status='preparing',
        issue=NULL, recipient=COALESCE(campaign_reports.recipient, excluded.recipient), updated_at=excluded.updated_at
      WHERE campaign_reports.status <> 'sent'`)
    .run(month, account.id, account.username, account.clientEmail, now);
}

export function saveReady(month: string, accountId: string, report: ReportData, analysis: string, issue: string | null) {
  const now = new Date().toISOString();
  db()
    .prepare(`UPDATE campaign_reports SET status='ready', report_json=?, analysis=?, issue=?, prepared_at=?, updated_at=?
      WHERE month=? AND account_id=?`)
    .run(JSON.stringify(report), analysis, issue, now, now, month, accountId);
}

export function saveError(month: string, accountId: string, issue: string) {
  db()
    .prepare(`UPDATE campaign_reports SET status=CASE WHEN report_json IS NULL THEN 'error' ELSE 'ready' END,
      issue=?, updated_at=? WHERE month=? AND account_id=?`)
    .run(issue, new Date().toISOString(), month, accountId);
}

export function updateDraft(
  month: string,
  accountId: string,
  changes: { analysis?: string; recipient?: string; subject?: string; message?: string },
) {
  const item = getCampaignItem(month, accountId);
  // Sent reports stay editable so they can be corrected and sent again.
  if (!item || (item.status !== "ready" && item.status !== "sent")) return false;
  const analysis = changes.analysis ?? item.analysis;
  // A warning about a missing analysis is resolved once one is written.
  const issue = analysis.trim() && item.issue?.startsWith("Analyse IA") ? null : item.issue;
  db()
    .prepare(`UPDATE campaign_reports SET analysis=?, recipient=?, subject=?, message=?, issue=?, updated_at=?
      WHERE month=? AND account_id=?`)
    .run(
      analysis,
      changes.recipient ?? item.recipient,
      changes.subject ?? item.subject,
      changes.message ?? item.message,
      issue,
      new Date().toISOString(),
      month,
      accountId,
    );
  return true;
}

export function markSending(month: string, accountId: string) {
  return db()
    .prepare(`UPDATE campaign_reports SET status='sending', issue=NULL, updated_at=? WHERE month=? AND account_id=? AND status IN ('ready', 'sent')`)
    .run(new Date().toISOString(), month, accountId).changes > 0;
}

export function markSent(month: string, accountId: string, recipient: string) {
  const now = new Date().toISOString();
  db()
    .prepare(`UPDATE campaign_reports SET status='sent', sent_at=?, sent_to=?, issue=NULL, updated_at=? WHERE month=? AND account_id=?`)
    .run(now, recipient, now, month, accountId);
}

/** Back to where it was: ready, or still sent (with its first sending date) when a resend failed. */
export function markSendFailed(month: string, accountId: string, issue: string) {
  db()
    .prepare(`UPDATE campaign_reports SET status=CASE WHEN sent_at IS NULL THEN 'ready' ELSE 'sent' END, issue=?, updated_at=? WHERE month=? AND account_id=?`)
    .run(issue, new Date().toISOString(), month, accountId);
}

/** After a server restart, nothing is running any more: settle the rows a job left behind. */
export function settleInterrupted(month: string) {
  const now = new Date().toISOString();
  db()
    .prepare(`UPDATE campaign_reports SET status=CASE WHEN report_json IS NULL THEN 'error' ELSE 'ready' END,
      issue='Préparation interrompue : relancez-la.', updated_at=? WHERE month=? AND status='preparing'`)
    .run(now, month);
  db()
    .prepare(`UPDATE campaign_reports SET status=CASE WHEN sent_at IS NULL THEN 'ready' ELSE 'sent' END,
      issue='Envoi interrompu : vérifiez la boîte d’envoi avant de renvoyer.', updated_at=? WHERE month=? AND status='sending'`)
    .run(now, month);
}

export function getCampaignRun(month: string) {
  return (db().prepare("SELECT started_at AS startedAt, done_at AS doneAt FROM campaign_runs WHERE month=?").get(month) ?? null) as
    | { startedAt: string; doneAt: string | null }
    | null;
}

export function markRunStarted(month: string) {
  db()
    .prepare("INSERT INTO campaign_runs (month, started_at) VALUES (?, ?) ON CONFLICT(month) DO NOTHING")
    .run(month, new Date().toISOString());
}

export function markRunDone(month: string) {
  const now = new Date().toISOString();
  db()
    .prepare("INSERT INTO campaign_runs (month, started_at, done_at) VALUES (?, ?, ?) ON CONFLICT(month) DO UPDATE SET done_at=excluded.done_at")
    .run(month, now, now);
}

/** Forgets every report of an account (used when demonstration accounts are removed). */
export function deleteAccountCampaigns(accountId: string) {
  db().prepare("DELETE FROM campaign_reports WHERE account_id=?").run(accountId);
}
