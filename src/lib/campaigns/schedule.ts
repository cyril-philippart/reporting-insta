import { isDemoAccount } from "../demo/accounts";
import { sendPreparationNotice } from "../email/report-mail";
import { formatPeriodLabel } from "../reporting/dates";
import { monthDueForPreparation } from "./months";
import { CampaignError, getCampaign, isCampaignBusy, prepareCampaign, sendableProblem } from "./service";
import { getCampaignRun, listCampaignItems, markRunDone, markRunStarted } from "./store";

const CHECK_INTERVAL_MS = 30 * 60_000;
const APP_URL = (process.env.APP_URL || "https://reporting-insta.cynes.fr").replace(/\/$/, "");

export function appUrl(path: string) {
  return `${APP_URL}${path}`;
}

async function notify(month: string) {
  const { items, period } = getCampaign(month);
  const lines = items
    .filter((item) => (item.status === "ready" || item.status === "error") && !isDemoAccount(item.accountId))
    .map((item) => {
      const problem = item.status === "ready" ? item.issue ?? sendableProblem(item) : null;
      return {
        username: item.username,
        recipient: item.recipient,
        state: item.status === "error" ? ("error" as const) : problem ? ("check" as const) : ("ready" as const),
        detail: item.status === "error" ? item.issue : problem,
      };
    });
  if (!lines.length) return;
  const sent = await sendPreparationNotice(formatPeriodLabel(period.start, period.end), lines, appUrl("/envois"));
  const count = (state: string) => lines.filter((line) => line.state === state).length;
  console.info(
    `[monthly-reports] ${month} préparé : ${count("ready")} prêt(s), ${count("check")} à vérifier, ${count("error")} en erreur${sent ? ", notification envoyée" : ""}`,
  );
}

let checking = false;

/**
 * From the 2nd of the month at 8 am (Paris), prepares the previous month's reports once and
 * e-mails the agency that they are ready to review. Nothing is ever sent to clients here.
 */
export async function runMonthlyPreparation(now = new Date()) {
  const month = monthDueForPreparation(now);
  if (!month || checking) return;
  const run = getCampaignRun(month);
  if (run?.doneAt) return;
  checking = true;
  try {
    if (!run) {
      // Already prepared by hand: nothing to do, and no need to announce it.
      if (listCampaignItems(month).length) return markRunDone(month);
      markRunStarted(month);
      try {
        await prepareCampaign(month);
      } catch (error) {
        if (error instanceof CampaignError) return markRunDone(month); // e.g. no account yet
        throw error;
      }
    } else if (isCampaignBusy(month)) {
      return;
    } else {
      // A restart interrupted the preparation: finish the accounts left without a report.
      const { items, missing } = getCampaign(month);
      const retry = [
        ...items.filter((item) => item.status === "error").map((item) => item.accountId),
        ...missing.map((account) => account.accountId),
      ];
      if (retry.length)
        await prepareCampaign(month, retry).catch((error) => {
          if (!(error instanceof CampaignError)) throw error;
        });
    }
    await notify(month);
    markRunDone(month);
  } catch (error) {
    console.error(`[monthly-reports] ${month} — ${error instanceof Error ? error.message : "erreur inconnue"}`);
  } finally {
    checking = false;
  }
}

let scheduled = false;

/** Checks at server start, then every 30 minutes. */
export function scheduleMonthlyPreparation() {
  if (scheduled) return;
  scheduled = true;
  void runMonthlyPreparation();
  setInterval(() => void runMonthlyPreparation(), CHECK_INTERVAL_MS).unref();
}
