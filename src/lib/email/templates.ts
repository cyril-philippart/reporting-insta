/**
 * HTML for the agency's own e-mails (reports ready, delivery summary). Table layout and inline
 * styles only: that is what e-mail clients (Gmail, Outlook, Apple Mail) render reliably.
 */

export function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[character] ?? character);
}

export type Tone = "green" | "amber" | "red" | "neutral";

const TONES: Record<Tone, { text: string; background: string }> = {
  green: { text: "#176b3d", background: "#e7f6ec" },
  amber: { text: "#8a5300", background: "#fff4e0" },
  red: { text: "#a82c35", background: "#fdeeee" },
  neutral: { text: "#536074", background: "#eef1f5" },
};

export type EmailStat = { value: number; label: string; tone: Tone };
export type EmailRow = { username: string; recipient: string; status: string; tone: Tone; detail?: string };

const FONT = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;";

function statCell({ value, label, tone }: EmailStat, width: string) {
  const color = value ? TONES[tone].text : "#a3abb8";
  return `<td width="${width}" style="padding:0 5px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e5e9ef;border-radius:6px;background:#fafbfc">
      <tr><td style="padding:14px 12px;text-align:center;${FONT}">
        <div style="font-size:28px;line-height:32px;font-weight:700;color:${color}">${value}</div>
        <div style="margin-top:2px;font-size:12px;line-height:16px;color:#687386;text-transform:uppercase;letter-spacing:0.04em">${escapeHtml(label)}</div>
      </td></tr>
    </table>
  </td>`;
}

function accountRow(row: EmailRow, last: boolean) {
  const tone = TONES[row.tone];
  const border = last ? "" : "border-bottom:1px solid #eef1f5;";
  return `<tr>
    <td style="padding:12px 0;${border}${FONT}">
      <div style="font-size:14px;line-height:20px;font-weight:700;color:#172033">@${escapeHtml(row.username)}</div>
      <div style="font-size:13px;line-height:18px;color:#687386">${escapeHtml(row.recipient)}</div>
      ${row.detail ? `<div style="margin-top:2px;font-size:12px;line-height:16px;color:${tone.text}">${escapeHtml(row.detail)}</div>` : ""}
    </td>
    <td align="right" valign="top" style="padding:12px 0 12px 12px;${border}${FONT}">
      <span style="display:inline-block;padding:4px 10px;border-radius:999px;background:${tone.background};color:${tone.text};font-size:12px;line-height:16px;font-weight:700;white-space:nowrap">${escapeHtml(row.status)}</span>
    </td>
  </tr>`;
}

export function renderAgencyEmail(input: {
  /** Shown in the inbox preview, next to the subject. */
  preheader: string;
  eyebrow: string;
  title: string;
  intro: string;
  stats: EmailStat[];
  rows: EmailRow[];
  cta: { label: string; href: string };
  footer: string;
}) {
  const statWidth = `${Math.floor(100 / input.stats.length)}%`;
  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(input.title)}</title></head>
<body style="margin:0;padding:0;background:#f4f6f8">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(input.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6f8">
  <tr><td align="center" style="padding:32px 16px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
      <tr><td style="padding:0 4px 16px;${FONT}">
        <table role="presentation" cellpadding="0" cellspacing="0"><tr>
          <td style="width:32px;height:32px;background:#172033;border-radius:6px;text-align:center;vertical-align:middle;color:#ffffff;font-size:14px;font-weight:700;${FONT}">C</td>
          <td style="padding-left:10px;font-size:16px;font-weight:700;color:#172033;${FONT}">CYNES Reporting</td>
        </tr></table>
      </td></tr>
      <tr><td style="background:#ffffff;border:1px solid #dfe3e8;border-radius:8px;overflow:hidden">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
          <tr><td style="height:4px;background:#45a7ee;font-size:0;line-height:0">&nbsp;</td></tr>
          <tr><td style="padding:28px 28px 8px;${FONT}">
            <div style="font-size:12px;line-height:16px;font-weight:700;color:#238bd0;text-transform:uppercase;letter-spacing:0.06em">${escapeHtml(input.eyebrow)}</div>
            <h1 style="margin:8px 0 0;font-size:22px;line-height:28px;font-weight:700;color:#172033">${escapeHtml(input.title)}</h1>
            <p style="margin:10px 0 0;font-size:15px;line-height:23px;color:#4a5568">${escapeHtml(input.intro)}</p>
          </td></tr>
          <tr><td style="padding:20px 23px 4px">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${input.stats.map((stat) => statCell(stat, statWidth)).join("")}</tr></table>
          </td></tr>
          ${input.rows.length ? `<tr><td style="padding:16px 28px 0">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${input.rows.map((row, index) => accountRow(row, index === input.rows.length - 1)).join("")}</table>
          </td></tr>` : ""}
          <tr><td style="padding:24px 28px 28px">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
              <td align="center" style="background:#172033;border-radius:6px">
                <a href="${escapeHtml(input.cta.href)}" style="display:block;padding:14px 20px;color:#ffffff;text-decoration:none;font-size:15px;font-weight:700;${FONT}">${escapeHtml(input.cta.label)}</a>
              </td>
            </tr></table>
          </td></tr>
        </table>
      </td></tr>
      <tr><td style="padding:16px 8px 0;text-align:center;font-size:12px;line-height:18px;color:#8a94a6;${FONT}">${escapeHtml(input.footer)}</td></tr>
    </table>
  </td></tr>
</table>
</body></html>`;
}
