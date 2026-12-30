import { listMonitoredAccounts } from "../accounts/store";
import { getMonitoringSnapshot, InstagramApiError } from "../instagram/client";
import { ALERT_KINDS, evaluateSnapshot, technicalAlert, tokenExpiryAlert, type AlertDraft } from "./rules";
import { getLastScan, pruneAlerts, recordScanFinished, recordScanStarted, saveAccountSnapshot, syncAccountAlerts } from "./store";

/** Accounts are checked every 6 hours; the schedule looks every 30 minutes whether one is due. */
export const SCAN_EVERY_MS = 6 * 3_600_000;
const CHECK_INTERVAL_MS = 30 * 60_000;
const FIRST_CHECK_DELAY_MS = 60_000;

// Route bundles may load this module more than once: the running check is shared.
const state = globalThis as typeof globalThis & { cynesAlertScan?: Promise<void> | null };

export function isScanRunning() {
  return Boolean(state.cynesAlertScan);
}

async function checkAccount(account: { id: string; username: string; tokenExpiresAt: string | null }) {
  const expiry = tokenExpiryAlert(account.id, account.tokenExpiresAt);
  try {
    const snapshot = await getMonitoringSnapshot(account.id);
    const drafts: AlertDraft[] = [...evaluateSnapshot(account.id, snapshot), ...(expiry ? [expiry] : [])];
    syncAccountAlerts(account.id, account.username, drafts, ALERT_KINDS);
    saveAccountSnapshot(account.id, {
      followersCount: snapshot.followersCount,
      views: snapshot.views,
      reach: snapshot.reach,
      month: snapshot.month,
      posts: snapshot.posts.slice(0, 12),
    });
  } catch (error) {
    const status = error instanceof InstagramApiError && error.reason !== "permission" ? error.status : 0;
    const reason = status === 401 ? "token_invalid" : status === 403 ? "api_blocked" : status === 404 ? "account_missing" : null;
    // Rate limit or a Meta hiccup: keep the current alerts and try again at the next check.
    if (!reason) {
      console.error(`[alerts] @${account.username} non vérifié — ${error instanceof Error ? error.message : "erreur inconnue"}`);
      if (expiry) syncAccountAlerts(account.id, account.username, [expiry], ["technical"]);
      return;
    }
    // The other alerts are kept as they were: nothing new is known about them.
    syncAccountAlerts(account.id, account.username, [technicalAlert(account.id, reason)], ["technical"]);
  }
}

/** Checks every account once. Concurrent calls share the same run. */
export function scanAlerts(): Promise<void> {
  state.cynesAlertScan ??= (async () => {
    try {
      recordScanStarted();
      const accounts = listMonitoredAccounts();
      pruneAlerts(accounts.map((account) => account.id));
      for (const account of accounts) await checkAccount(account);
      recordScanFinished();
      console.info(`[alerts] ${accounts.length} compte(s) vérifié(s)`);
    } catch (error) {
      console.error(`[alerts] vérification impossible — ${error instanceof Error ? error.message : "erreur inconnue"}`);
    } finally {
      state.cynesAlertScan = null;
    }
  })();
  return state.cynesAlertScan;
}

export function isScanDue(finishedAt: string | null, now = Date.now()) {
  if (!finishedAt) return true;
  const last = Date.parse(finishedAt);
  return Number.isNaN(last) || now - last >= SCAN_EVERY_MS;
}

let scheduled = false;

export function scheduleAlertScans() {
  if (scheduled) return;
  scheduled = true;
  const check = () => {
    if (isScanDue(getLastScan().finishedAt)) void scanAlerts();
  };
  setTimeout(check, FIRST_CHECK_DELAY_MS).unref();
  setInterval(check, CHECK_INTERVAL_MS).unref();
}
