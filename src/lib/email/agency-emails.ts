import { renderAgencyEmail } from "./templates";

export type DeliveryLine = { username: string; recipient: string; sent: boolean; detail?: string };

function plural(count: number, singular: string, pluralForm: string) {
  return `${count} ${count > 1 ? pluralForm : singular}`;
}

const FOOTER = "E-mail automatique de CYNES Reporting Instagram. Les rapports sont préparés le 2 de chaque mois à 8 h.";

/** Summary of a sending run: who got their report, what failed. */
export function buildDeliverySummary(periodLabel: string, lines: DeliveryLine[], link: string) {
  const sent = lines.filter((line) => line.sent).length;
  const failed = lines.length - sent;
  const label = periodLabel.toLowerCase();
  const counts = [plural(sent, "envoyé", "envoyés"), failed ? plural(failed, "échec", "échecs") : ""].filter(Boolean).join(", ");
  const when = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" }).format(new Date());
  const title = failed
    ? `${plural(failed, "rapport n’a", "rapports n’ont")} pas pu être ${failed > 1 ? "envoyés" : "envoyé"}`
    : `${sent > 1 ? `Les ${sent} rapports` : "Le rapport"} de ${label} ${sent > 1 ? "sont partis" : "est parti"}`;
  const intro = failed
    ? `Envoi du ${when} : ${counts}. Ouvrez l’envoi des rapports pour vérifier l’adresse puis renvoyer.`
    : `Envoi du ${when}. Chaque client a reçu son rapport PDF par e-mail.`;
  const html = renderAgencyEmail({
    preheader: `${counts} · rapports Instagram de ${label}`,
    eyebrow: "Récapitulatif d’envoi",
    title,
    intro,
    stats: [
      { value: sent, label: sent > 1 ? "Envoyés" : "Envoyé", tone: "green" },
      { value: failed, label: failed > 1 ? "Échecs" : "Échec", tone: "red" },
    ],
    rows: lines.map((line) => ({
      username: line.username,
      recipient: line.recipient,
      status: line.sent ? "Envoyé" : "Échec",
      tone: line.sent ? "green" : "red",
      detail: line.detail,
    })),
    cta: { label: "Voir l’envoi des rapports", href: link },
    footer: FOOTER,
  });
  const text = [
    "Bonjour,",
    "",
    `${title}.`,
    intro,
    "",
    ...lines.map((line) => `${line.sent ? "✓ Envoyé" : "✗ Échec"} · @${line.username} → ${line.recipient}${line.detail ? ` (${line.detail})` : ""}`),
    "",
    `Voir l’envoi des rapports : ${link}`,
  ].join("\n");
  return { subject: `Rapports de ${label} : ${counts}`, text, html };
}

export type PreparedLine = { username: string; recipient: string | null; state: "ready" | "check" | "error"; detail?: string | null };

/** "Reports ready to review", once the month's reports have been prepared. */
export function buildPreparationNotice(periodLabel: string, lines: PreparedLine[], link: string) {
  const label = periodLabel.toLowerCase();
  const total = lines.length;
  const ready = lines.filter((line) => line.state === "ready").length;
  const toCheck = lines.filter((line) => line.state === "check").length;
  const errors = lines.filter((line) => line.state === "error").length;
  const issues = toCheck + errors;
  const title = `${total > 1 ? `Vos ${total} rapports` : "Votre rapport"} de ${label} ${total > 1 ? "sont prêts" : "est prêt"}`;
  const many = total > 1;
  const intro = issues
    ? `${many ? "Vos rapports n’attendent" : "Votre rapport n’attend"} plus que votre relecture. ${plural(issues, "point est", "points sont")} à régler avant l’envoi : ouvrez l’envoi des rapports pour les voir.`
    : `${many ? "Vos rapports n’attendent" : "Votre rapport n’attend"} plus que votre relecture avant de partir chez ${many ? "vos clients" : "votre client"}.`;
  const html = renderAgencyEmail({
    preheader: issues ? `${plural(issues, "rapport", "rapports")} à vérifier avant l’envoi` : "Relisez puis envoyez en un clic",
    eyebrow: "Préparation automatique",
    title,
    intro,
    stats: [
      { value: ready, label: ready > 1 ? "Prêts" : "Prêt", tone: "green" },
      { value: toCheck, label: "À vérifier", tone: "amber" },
      { value: errors, label: errors > 1 ? "Erreurs" : "Erreur", tone: "red" },
    ],
    rows: [],
    cta: { label: "Voir les rapports", href: link },
    footer: FOOTER,
  });
  const text = [
    "Bonjour,",
    "",
    `${title}.`,
    intro,
    "",
    `Prêts : ${ready} · À vérifier : ${toCheck} · Erreurs : ${errors}`,
    "",
    `Voir les rapports : ${link}`,
  ].join("\n");
  const subject = `${title}${issues ? ` · ${plural(issues, "à vérifier", "à vérifier")}` : ""}`;
  return { subject, text, html };
}
