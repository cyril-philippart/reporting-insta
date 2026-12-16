import nodemailer from "nodemailer";
import type { ReportData } from "../reporting/types";
import { formatPeriodLabel } from "../reporting/dates";
import { generateReportPdf } from "../pdf/generate";
import { escapeHtml } from "./templates";
import { isDemoAccount } from "../demo/accounts";
import {
  buildDeliverySummary,
  buildPreparationNotice,
  type DeliveryLine,
  type PreparedLine,
} from "./agency-emails";

export type { DeliveryLine, PreparedLine };

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isEmailSimulationEnabled() {
  return process.env.NODE_ENV !== "production" && process.env.EMAIL_SIMULATION === "true";
}

function smtpConfiguration() {
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASSWORD;
  const fromEmail = process.env.SMTP_FROM_EMAIL || user;
  if (!host || !user || !pass || !fromEmail) return null;
  const port = Number(process.env.SMTP_PORT || 465);
  return {
    host,
    port,
    secure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === "true" : port === 465,
    auth: { user, pass },
    from: { name: process.env.SMTP_FROM_NAME || "CYNES Reporting Instagram", address: fromEmail },
  };
}

export class EmailConfigurationError extends Error {
  constructor() {
    super("L’envoi d’e-mails n’est pas encore configuré sur le serveur.");
  }
}


export function defaultEmailSubject(report: ReportData) {
  return `Rapport Instagram @${report.account.username} - ${formatPeriodLabel(report.period.start, report.period.end)}`;
}

export function defaultEmailMessage(periodEnd: string) {
  const month = new Intl.DateTimeFormat("fr-FR", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${periodEnd}T12:00:00Z`));
  const period = /^[aeiouyh]/i.test(month) ? `d’${month}` : `de ${month}`;
  return `Bonjour,\n\nVeuillez trouver ci-joint votre rapport de performances Instagram pour le mois ${period}.\n\nBien cordialement,\nL’équipe CYNES`;
}

/**
 * Generates the PDF and e-mails it to the client. Unless `internalCopy` is false, the agency
 * also gets a copy at REPORT_EMAIL_BCC (the monthly sending page sends a summary instead).
 */
export async function sendReportEmail(input: {
  report: ReportData;
  analysis: string;
  recipient: string;
  subject?: string;
  message?: string;
  internalCopy?: boolean;
}): Promise<{ simulated: boolean }> {
  // A demonstration account is never e-mailed, whatever the configuration.
  if (isEmailSimulationEnabled() || isDemoAccount(input.report.account.id)) return { simulated: true };
  const smtp = smtpConfiguration();
  if (!smtp) throw new EmailConfigurationError();

  const { report } = input;
  const subject = input.subject || defaultEmailSubject(report);
  const pdf = await generateReportPdf(report, input.analysis);
  const emailMessage = input.message || defaultEmailMessage(report.period.end);
  const safeMessage = escapeHtml(emailMessage).replace(/\n/g, "<br>");
  const transporter = nodemailer.createTransport(smtp);
  const emailContent = {
    text: emailMessage,
    html: `<div style="font-family:Arial,sans-serif;color:#172033;line-height:1.6"><p>${safeMessage}</p></div>`,
    attachments: [{
      filename: `cynes-instagram-${report.period.start}-${report.period.end}.pdf`,
      content: pdf,
      contentType: "application/pdf" as const,
    }],
  };
  await transporter.sendMail({ from: smtp.from, to: input.recipient, subject, ...emailContent });
  const internalCopyRecipient = process.env.REPORT_EMAIL_BCC?.trim();
  if (internalCopyRecipient && input.internalCopy !== false) {
    await transporter.sendMail({
      from: smtp.from,
      to: internalCopyRecipient,
      subject: `COPIE INTERNE - ${subject}`,
      ...emailContent,
    });
  }
  return { simulated: false };
}

/** Sends an e-mail to the agency itself (REPORT_EMAIL_BCC). Returns false when it is not configured. */
async function sendToAgency(email: { subject: string; text: string; html: string }) {
  const agency = process.env.REPORT_EMAIL_BCC?.trim();
  const smtp = smtpConfiguration();
  if (!agency || !smtp || isEmailSimulationEnabled()) return false;
  await nodemailer.createTransport(smtp).sendMail({ from: smtp.from, to: agency, ...email });
  return true;
}

/** Summary of a sending run for the agency: who got their report, what failed. */
export async function sendDeliverySummary(periodLabel: string, lines: DeliveryLine[], link: string) {
  if (!lines.length) return false;
  return sendToAgency(buildDeliverySummary(periodLabel, lines, link));
}

/** Tells the agency that the month's reports are ready to review. */
export async function sendPreparationNotice(periodLabel: string, lines: PreparedLine[], link: string) {
  if (!lines.length) return false;
  return sendToAgency(buildPreparationNotice(periodLabel, lines, link));
}
