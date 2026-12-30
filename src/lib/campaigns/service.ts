import { listAccounts } from "../accounts/store";
import { generateReportAnalysis } from "../ai/analysis";
import {
  defaultEmailMessage,
  EMAIL_PATTERN,
  sendDeliverySummary,
  sendReportEmail,
  type DeliveryLine,
} from "../email/report-mail";
import { formatPeriodLabel } from "../reporting/dates";
import { getInstagramReport } from "../instagram/client";
import { isDemoAccount } from "../demo/accounts";
import type { ReportData } from "../reporting/types";
import {
  getCampaignItem,
  listCampaignItems,
  listCampaignMonths,
  markPreparing,
  markSending,
  markSendFailed,
  markSent,
  saveError,
  saveReady,
  settleInterrupted,
  type CampaignItem,
} from "./store";
import { CampaignError, isMonthComplete, monthPeriod, recentMonths } from "./months";

export { CampaignError };

function assertComplete(month: string) {
  if (!isMonthComplete(month)) throw new CampaignError("Ce mois n’est pas encore terminé.");
}

// One background job (preparation or sending) per month at a time. Kept on globalThis:
// each route may get its own copy of this module, but they must all see the same jobs.
const globalJobs = globalThis as typeof globalThis & { cynesCampaignJobs?: Map<string, Promise<void>> };
const jobs = (globalJobs.cynesCampaignJobs ??= new Map());

function runJob(month: string, job: () => Promise<void>): Promise<void> {
  if (jobs.has(month)) throw new CampaignError("Une opération est déjà en cours pour ce mois.");
  const running = job()
    .catch((error) => console.error(`[campaign ${month}]`, error instanceof Error ? error.message : error))
    .finally(() => jobs.delete(month));
  jobs.set(month, running);
  return running;
}

export function isCampaignBusy(month: string) {
  return jobs.has(month);
}

export type CampaignView = {
  month: string;
  period: { start: string; end: string };
  busy: boolean;
  items: CampaignItem[];
  /** Active accounts with no report for this month yet. */
  missing: Array<{ accountId: string; username: string; recipient: string | null }>;
  months: Array<{ month: string; total: number; sent: number }>;
};

export function getCampaign(month: string): CampaignView {
  const period = monthPeriod(month);
  if (!jobs.has(month)) settleInterrupted(month);
  // The e-mail texts are shown (and edited) with their default wording filled in.
  const items = listCampaignItems(month).map((item) => ({
    ...item,
    subject: item.subject || `Rapport Instagram @${item.username} - ${formatPeriodLabel(period.start, period.end)}`,
    message: item.message || defaultEmailMessage(period.end),
  }));
  const known = new Set(items.map((item) => item.accountId));
  const missing = listAccounts()
    // Accounts connected by Meta's reviewers are test accounts, not clients: no monthly report.
    .filter((account) => account.active && !account.reviewer && !known.has(account.id))
    .map((account) => ({ accountId: account.id, username: account.username, recipient: account.clientEmail }));
  const history = new Map(listCampaignMonths().map((summary) => [summary.month, summary]));
  const months = recentMonths().map((value) => history.get(value) ?? { month: value, total: 0, sent: 0 });
  return { month, period, busy: jobs.has(month), items, missing, months };
}

export type AccountReportsView = {
  reports: Array<{
    month: string;
    busy: boolean;
    row: CampaignView["items"][number] | (CampaignView["missing"][number] & { status: "missing" });
  }>;
};

/** One account's reports, most recent month first: the last complete month, then every month with a report. */
export function getAccountReports(accountId: string): AccountReportsView {
  const reports: AccountReportsView["reports"] = [];
  recentMonths().forEach((month, index) => {
    const campaign = getCampaign(month);
    const item = campaign.items.find((entry) => entry.accountId === accountId);
    const missing = campaign.missing.find((entry) => entry.accountId === accountId);
    if (item) reports.push({ month, busy: campaign.busy, row: item });
    else if (index === 0 && missing) reports.push({ month, busy: campaign.busy, row: { ...missing, status: "missing" } });
  });
  return { reports };
}

/** Meta's image URLs expire within days: embed the thumbnails so a report reviewed today still renders later. */
async function embedThumbnails(report: ReportData): Promise<ReportData> {
  const topContent = await Promise.all(report.topContent.map(async (item) => {
    if (!item.imageUrl || item.imageUrl.startsWith("data:")) return item;
    try {
      const response = await fetch(item.imageUrl, { cache: "no-store", signal: AbortSignal.timeout(15_000) });
      const type = response.headers.get("content-type") ?? "";
      if (!response.ok || !type.startsWith("image/")) return item;
      const bytes = Buffer.from(await response.arrayBuffer());
      return { ...item, imageUrl: `data:${type};base64,${bytes.toString("base64")}` };
    } catch {
      return item;
    }
  }));
  return { ...report, topContent };
}

/** Prepares the month's reports (all active accounts, or the given ones) in the background; resolves when done. */
export function prepareCampaign(month: string, accountIds?: string[]): Promise<void> {
  assertComplete(month);
  const sent = new Set(listCampaignItems(month).filter((item) => item.status === "sent").map((item) => item.accountId));
  const accounts = listAccounts().filter((account) =>
    account.active && !account.reviewer && !sent.has(account.id) && (!accountIds || accountIds.includes(account.id)));
  if (!accounts.length) throw new CampaignError("Aucun rapport à préparer.");
  const { start, end } = monthPeriod(month);
  return runJob(month, async () => {
    accounts.forEach((account) => markPreparing(month, account));
    // One account at a time: Meta and OpenAI are not flooded however many clients there are.
    for (const account of accounts) {
      try {
        const report = await embedThumbnails(await getInstagramReport(start, end, account.id));
        let analysis = "";
        try {
          analysis = await generateReportAnalysis(report);
        } catch {
          /* The report is still usable: the analysis can be written or regenerated by hand. */
        }
        saveReady(month, account.id, report, analysis, analysis ? null : "Analyse IA indisponible : régénérez-la ou rédigez-la.");
      } catch (error) {
        saveError(month, account.id, error instanceof Error ? error.message : "Les statistiques n’ont pas pu être récupérées.");
      }
    }
  });
}

/** Regenerates one report's AI analysis from its stored figures. */
export async function regenerateAnalysis(month: string, accountId: string) {
  const item = getCampaignItem(month, accountId);
  if (!item?.report || (item.status !== "ready" && item.status !== "sent"))
    throw new CampaignError("Ce rapport n’est pas modifiable.");
  return generateReportAnalysis(item.report);
}

export function sendableProblem(item: CampaignItem) {
  if (item.status !== "ready" && item.status !== "sent") return "Rapport non prêt.";
  if (!item.recipient || !EMAIL_PATTERN.test(item.recipient)) return "Adresse e-mail manquante ou invalide.";
  if (!item.analysis.trim()) return "Analyse manquante.";
  return null;
}

/**
 * E-mails the given reports in the background, one after the other. Already sent reports are
 * sent again only when asked for explicitly. The agency then gets one summary of the run.
 */
export function sendCampaign(month: string, accountIds: string[]) {
  const items = listCampaignItems(month).filter((item) => accountIds.includes(item.accountId) && !sendableProblem(item));
  if (!items.length) throw new CampaignError("Aucun rapport prêt à envoyer.");
  return runJob(month, async () => {
    const queued = items.filter((item) => markSending(month, item.accountId));
    const summary: DeliveryLine[] = [];
    for (const { accountId, username } of queued) {
      const item = getCampaignItem(month, accountId);
      if (!item?.report || !item.recipient) {
        markSendFailed(month, accountId, "Rapport introuvable.");
        summary.push({ username, recipient: item?.recipient ?? "—", sent: false, detail: "Rapport introuvable." });
        continue;
      }
      try {
        const { simulated } = await sendReportEmail({
          report: item.report,
          analysis: item.analysis,
          recipient: item.recipient,
          subject: item.subject ?? undefined,
          message: item.message ?? undefined,
          internalCopy: false,
        });
        // A simulated send (local testing) must neither look like a real one nor lock the report.
        if (isDemoAccount(accountId)) {
          markSendFailed(month, accountId, "Compte de démonstration : aucun e-mail n’est parti.");
          continue; // nor does it appear in the agency's summary
        }
        if (simulated) markSendFailed(month, accountId, "Envoi simulé (EMAIL_SIMULATION) : aucun e-mail n’est parti.");
        else markSent(month, accountId, item.recipient);
        summary.push({ username, recipient: item.recipient, sent: true });
      } catch (error) {
        console.error(`[campaign ${month}] @${item.username} non envoyé —`, error instanceof Error ? error.message : error);
        markSendFailed(month, accountId, "L’e-mail n’a pas pu être envoyé : vérifiez l’adresse et la configuration e-mail.");
        summary.push({ username, recipient: item.recipient, sent: false, detail: "envoi impossible" });
      }
    }
    try {
      const { start, end } = monthPeriod(month);
      await sendDeliverySummary(formatPeriodLabel(start, end), summary, `${(process.env.APP_URL || "https://reporting-insta.cynes.fr").replace(/\/$/, "")}/envois`);
    } catch (error) {
      console.error(`[campaign ${month}] récapitulatif non envoyé —`, error instanceof Error ? error.message : error);
    }
  });
}
