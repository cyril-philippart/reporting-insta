"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Check,
  CircleAlert,
  Download,
  Eye,
  LoaderCircle,
  Mail,
  Pencil,
  RefreshCw,
  RotateCw,
  Send,
  Sparkles,
  TriangleAlert,
  X,
} from "lucide-react";
import { AccountTitle } from "./account-avatar";
import { apiFetch } from "./api-fetch";
import type { ManagedAccount } from "./app-shell";
import { PdfPreviewDialog } from "./pdf-preview-dialog";
import { formatPeriodLabel } from "@/lib/reporting/dates";

type Status = "preparing" | "ready" | "error" | "sending" | "sent";

type Item = {
  accountId: string;
  username: string;
  recipient: string | null;
  status: Status;
  analysis: string;
  issue: string | null;
  preparedAt: string | null;
  sentAt: string | null;
  sentTo: string | null;
  subject: string;
  message: string;
};

type Campaign = {
  month: string;
  period: { start: string; end: string };
  busy: boolean;
  items: Item[];
  missing: Array<{ accountId: string; username: string; recipient: string | null }>;
  months: Array<{ month: string; total: number; sent: number }>;
};

/** A row of the list: a prepared report, or an account with nothing prepared yet. */
type Row = Item | (Campaign["missing"][number] & { status: "missing" });

// Checkbox · account · status · actions. The table only appears once the actions fit on one line.
// The status sits under the account, so the actions have room on one line.
const TABLE_COLUMNS = "xl:grid-cols-[16px_minmax(0,1fr)_auto]";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const sentFormatter = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Paris",
});

function monthLabel(month: string) {
  const [year, index] = month.split("-").map(Number);
  const last = new Date(Date.UTC(year, index, 0)).getUTCDate();
  return formatPeriodLabel(`${month}-01`, `${month}-${String(last).padStart(2, "0")}`);
}

/** Why a prepared report cannot be sent yet, or null when it can. */
function sendProblem(row: Row) {
  if (row.status !== "ready") return "Rapport non prêt.";
  if (!row.recipient || !emailPattern.test(row.recipient)) return "Ajoutez l’adresse e-mail du client.";
  if (!row.analysis.trim()) return "Rédigez ou régénérez l’analyse.";
  return null;
}

async function readJson<T>(response: Response): Promise<T> {
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error((payload as { error?: string }).error ?? "Une erreur inattendue est survenue.");
  return payload as T;
}

async function fetchReportPdf(month: string, accountId: string) {
  const response = await apiFetch(`/api/campaigns/report?month=${month}&accountId=${encodeURIComponent(accountId)}`);
  if (!response.ok) await readJson(response);
  return response.blob();
}

/** Saves the report's PDF, named after the account and the month. */
async function downloadReport(month: string, row: { accountId: string; username: string }) {
  const url = URL.createObjectURL(await fetchReportPdf(month, row.accountId));
  const link = document.createElement("a");
  link.href = url;
  link.download = `cynes-instagram-${row.username}-${month}.pdf`;
  document.body.append(link);
  link.click();
  link.remove();
  // Safari reads the file after the click: let it finish before freeing it.
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

function confirmResend(row: Item) {
  const when = row.sentAt ? sentFormatter.format(new Date(row.sentAt)) : "";
  return confirm(`Ce rapport a déjà été envoyé le ${when} à ${row.sentTo}.

Le renvoyer à ${row.recipient} ?`);
}

/** Monthly reports of every account (agency mode), or every month of one account when `account` is given. */
export function Campaigns({ account }: { account?: ManagedAccount } = {}) {
  return account ? <AccountReports account={account} /> : <AgencyCampaigns />;
}

/** One account's reports, month after month, most recent first. */
function AccountReports({ account }: { account: ManagedAccount }) {
  const [reports, setReports] = useState<Array<{ month: string; busy: boolean; row: Row }> | null>(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<{ month: string; item: Item; kind: "pdf" | "email" } | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  // "month:action" of the button waiting for its PDF.
  const [pending, setPending] = useState("");

  const load = useCallback(async () => {
    try {
      const data = await readJson<{ reports: Array<{ month: string; busy: boolean; row: Row }> }>(
        await apiFetch(`/api/campaigns?accountId=${encodeURIComponent(account.id)}`),
      );
      setReports(data.reports);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Chargement impossible.");
    }
  }, [account.id]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  // While a report is being prepared or sent, follow its progress.
  const busy = reports?.some((report) => report.busy || report.row.status === "preparing" || report.row.status === "sending") ?? false;
  useEffect(() => {
    if (!busy) return;
    const timer = window.setTimeout(() => void load(), 2000);
    return () => window.clearTimeout(timer);
  }, [busy, reports, load]);

  useEffect(
    () => () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    },
    [previewUrl],
  );

  async function run(month: string, action: "prepare" | "send") {
    setError("");
    try {
      await readJson(
        await apiFetch("/api/campaigns", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ month, action, accountIds: [account.id] }),
        }),
      );
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Opération impossible.");
    }
  }

  async function withPdf(key: string, task: () => Promise<void>, failure: string) {
    setPending(key);
    setError("");
    try {
      await task();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : failure);
    } finally {
      setPending("");
    }
  }

  return (
    <Shell>
      {previewUrl && <PdfPreviewDialog url={previewUrl} onClose={() => setPreviewUrl("")} />}
      {editing && (
        <EditDialog
          month={editing.month}
          item={editing.item}
          kind={editing.kind}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void load();
          }}
        />
      )}
      <div className="mb-6">
        <AccountTitle account={account} title="Rapports" subtitle="Rapports mensuels à relire et envoyer" />
      </div>
      {error && <Alert>{error}</Alert>}
      {!reports ? (
        !error && <Placeholder><LoaderCircle className="mx-auto animate-spin text-[#238bd0]" /></Placeholder>
      ) : reports.length === 0 ? (
        <Placeholder>
          <b>Aucun rapport pour ce compte</b>
          <p className="mt-1">Les rapports mensuels apparaîtront ici une fois préparés.</p>
        </Placeholder>
      ) : (
        <ul className="mt-6 divide-y divide-[#e5e9ef] border border-[#dfe3e8] bg-white">
          {reports.map(({ month, busy: monthBusy, row }) => {
            const label = monthLabel(month);
            return (
              <li key={month} className="grid gap-x-4 gap-y-3 px-4 py-4 sm:px-6 xl:grid-cols-[minmax(0,1fr)_auto] xl:items-center">
                <div className="min-w-0">
                  <b className="block text-sm">{label}</b>
                  <div className="mt-1.5">
                    <StatusBadge row={row} problem={sendProblem(row)} />
                  </div>
                </div>
                <ReportActions
                  row={row}
                  busy={monthBusy}
                  previewing={pending === `${month}:preview`}
                  downloading={pending === `${month}:download`}
                  onPreview={() =>
                    void withPdf(`${month}:preview`, async () => setPreviewUrl(URL.createObjectURL(await fetchReportPdf(month, row.accountId))), "Aperçu impossible.")
                  }
                  onDownload={() => void withPdf(`${month}:download`, () => downloadReport(month, row), "Téléchargement impossible.")}
                  onEdit={(item, kind) => setEditing({ month, item, kind })}
                  onPrepare={() => void run(month, "prepare")}
                  onSend={() => {
                    if (confirm(`Envoyer le rapport de ${label.toLowerCase()} ?\n\n@${row.username} → ${row.recipient}`)) void run(month, "send");
                  }}
                  onResend={(item) => {
                    if (confirmResend(item)) void run(month, "send");
                  }}
                />
              </li>
            );
          })}
        </ul>
      )}
    </Shell>
  );
}

/** A report's buttons: read it, save it, edit it, then send it (or prepare it first). */
function ReportActions({
  row,
  busy,
  previewing,
  downloading,
  onPreview,
  onDownload,
  onEdit,
  onPrepare,
  onSend,
  onResend,
  className = "",
}: {
  row: Row;
  busy: boolean;
  previewing: boolean;
  downloading: boolean;
  onPreview: () => void;
  onDownload: () => void;
  onEdit: (item: Item, kind: "pdf" | "email") => void;
  onPrepare: () => void;
  onSend: () => void;
  onResend: (item: Item) => void;
  className?: string;
}) {
  const problem = sendProblem(row);
  return (
    <div className={`grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center xl:flex-nowrap xl:justify-end ${className}`}>
      {(row.status === "ready" || row.status === "sent") && (
        <>
          <RowButton onClick={onPreview} disabled={previewing}>
            {previewing ? <LoaderCircle size={14} className="animate-spin" /> : <Eye size={14} />}
            Aperçu
          </RowButton>
          <RowButton onClick={onDownload} disabled={downloading}>
            {downloading ? <LoaderCircle size={14} className="animate-spin" /> : <Download size={14} />}
            Télécharger
          </RowButton>
          <RowButton onClick={() => onEdit(row, "pdf")} disabled={busy}>
            <Pencil size={14} />
            Modifier le rapport
          </RowButton>
          <RowButton onClick={() => onEdit(row, "email")} disabled={busy}>
            <Mail size={14} />
            Modifier l’e-mail
          </RowButton>
        </>
      )}
      {(row.status === "ready" || row.status === "error" || row.status === "missing") && (
        <RowButton
          disabled={busy}
          className="col-span-2 sm:col-span-1"
          onClick={() => {
            if (
              row.status === "ready" &&
              !confirm(`Actualiser le rapport de @${row.username} ? Les statistiques seront récupérées à nouveau et l’analyse sera réécrite.`)
            )
              return;
            onPrepare();
          }}
        >
          <RefreshCw size={14} />
          {row.status === "missing" ? "Préparer" : row.status === "error" ? "Réessayer" : "Actualiser"}
        </RowButton>
      )}
      {row.status === "ready" && (
        <button
          type="button"
          onClick={onSend}
          disabled={!!problem || busy}
          title={problem ?? undefined}
          className="col-span-2 flex h-11 w-full items-center justify-center gap-2 bg-[#172033] px-4 text-sm font-semibold text-white hover:bg-[#273550] disabled:opacity-40 sm:h-9 sm:w-auto"
        >
          <Send size={14} />
          Envoyer
        </button>
      )}
      {row.status === "sent" && (
        <button
          type="button"
          onClick={() => onResend(row)}
          disabled={busy || !row.recipient}
          className="col-span-2 flex h-11 w-full items-center justify-center gap-2 bg-[#172033] px-4 text-sm font-semibold text-white hover:bg-[#273550] disabled:opacity-40 sm:h-9 sm:w-auto"
        >
          <RotateCw size={14} />
          Renvoyer
        </button>
      )}
    </div>
  );
}

/** Every account's reports for one month, chosen at the top. */
function AgencyCampaigns() {
  const [month, setMonth] = useState("");
  const [campaign, setCampaign] = useState<Campaign | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  // Unchecked rows: every report ready to go is selected by default, including ones that become ready later.
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<{ item: Item; kind: "pdf" | "email" } | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [downloading, setDownloading] = useState("");
  const [previewing, setPreviewing] = useState("");

  const load = useCallback(async (value: string) => {
    try {
      const data = await readJson<Campaign>(await apiFetch(`/api/campaigns${value ? `?month=${value}` : ""}`));
      setCampaign(data);
      setMonth(data.month);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Chargement impossible.");
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(""), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  // While reports are being prepared or sent, follow their progress.
  useEffect(() => {
    if (!campaign?.busy) return;
    const timer = window.setTimeout(() => void load(campaign.month), 2000);
    return () => window.clearTimeout(timer);
  }, [campaign, load]);

  useEffect(
    () => () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    },
    [previewUrl],
  );

  async function run(action: "prepare" | "send", accountIds?: string[]) {
    if (!campaign) return;
    setError("");
    setNotice("");
    try {
      const data = await readJson<Campaign>(
        await apiFetch("/api/campaigns", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ month: campaign.month, action, accountIds }),
        }),
      );
      setCampaign(data);
      if (action === "send")
        setNotice(`Envoi de ${accountIds?.length ?? 0} rapport${(accountIds?.length ?? 0) > 1 ? "s" : ""} en cours…`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Opération impossible.");
    }
  }

  async function download(row: { accountId: string; username: string }) {
    if (!campaign) return;
    setDownloading(row.accountId);
    setError("");
    try {
      await downloadReport(campaign.month, row);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Téléchargement impossible.");
    } finally {
      setDownloading("");
    }
  }

  async function preview(accountId: string) {
    if (!campaign) return;
    setPreviewing(accountId);
    setError("");
    try {
      setPreviewUrl(URL.createObjectURL(await fetchReportPdf(campaign.month, accountId)));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Aperçu impossible.");
    } finally {
      setPreviewing("");
    }
  }

  if (!campaign)
    return (
      <Shell>
        {error ? <Alert>{error}</Alert> : <Placeholder><LoaderCircle className="mx-auto animate-spin text-[#238bd0]" /></Placeholder>}
      </Shell>
    );

  const rows: Row[] = [
    ...campaign.items,
    ...campaign.missing.map((item) => ({ ...item, status: "missing" as const })),
  ].sort((a, b) => a.username.localeCompare(b.username));
  const sendable = rows.filter((row) => !sendProblem(row));
  const selected = sendable.filter((row) => !excluded.has(row.accountId));
  const count = (status: Row["status"]) => rows.filter((row) => row.status === status).length;
  const toCheck = rows.filter((row) => row.status === "ready" && sendProblem(row)).length;
  const sent = count("sent");
  const preparing = count("preparing");
  const sending = count("sending");
  const missing = count("missing");
  const nothingPrepared = campaign.items.length === 0;
  const label = monthLabel(campaign.month);

  function toggle(accountId: string) {
    setExcluded((current) => {
      const next = new Set(current);
      if (next.has(accountId)) next.delete(accountId);
      else next.add(accountId);
      return next;
    });
  }

  function resend(row: Item) {
    if (confirmResend(row)) void run("send", [row.accountId]);
  }

  function toggleAll() {
    setExcluded(selected.length === sendable.length ? new Set(sendable.map((row) => row.accountId)) : new Set());
  }

  function send(targets: Row[]) {
    const ids = targets.map((row) => row.accountId);
    const names = targets.map((row) => `@${row.username} → ${row.recipient}`).join("\n");
    if (!confirm(`Envoyer ${ids.length > 1 ? `${ids.length} rapports` : "le rapport"} de ${label.toLowerCase()} ?\n\n${names}`)) return;
    void run("send", ids);
  }
  const allSelected = selected.length === sendable.length;

  return (
    <Shell>
      {previewUrl && <PdfPreviewDialog url={previewUrl} onClose={() => setPreviewUrl("")} />}
      {editing && (
        <EditDialog
          month={campaign.month}
          item={editing.item}
          kind={editing.kind}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void load(campaign.month);
          }}
        />
      )}

      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">Envoi des rapports</h1>
          <p className="mt-2 text-sm text-[#687386]">Préparez, relisez puis envoyez les rapports mensuels de tous vos clients.</p>
        </div>
        <label className="w-full text-xs font-semibold uppercase text-[#687386] sm:w-64">
          Mois du rapport
          <select
            value={month}
            onChange={(event) => {
              setExcluded(new Set());
              setNotice("");
              setError("");
              void load(event.target.value);
            }}
            className="mt-2 h-11 w-full border border-[#cfd5dd] bg-white px-3 text-sm font-semibold normal-case text-[#172033] outline-none focus:border-[#238bd0]"
          >
            {campaign.months.map((option) => (
              <option key={option.month} value={option.month}>
                {monthLabel(option.month)}
                {option.total ? ` · ${option.sent}/${option.total} ${option.sent > 1 ? "envoyés" : "envoyé"}` : ""}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Summary and the two actions of the page: prepare, then send. */}
      <section className="-mx-5 flex flex-col gap-4 border-y border-[#dfe3e8] bg-white px-5 py-4 sm:mx-0 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          <Counter value={sendable.length} label={sendable.length > 1 ? "prêts" : "prêt"} color="#178153" />
          <Counter value={toCheck} label="à vérifier" color="#b26a00" />
          <Counter value={count("error")} label="en erreur" color="#a82c35" />
          <Counter value={sent} label={`${sent > 1 ? "envoyés" : "envoyé"} sur ${rows.length}`} color="#172033" />
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          {(nothingPrepared || missing > 0) && (
            <button
              onClick={() => void run("prepare", nothingPrepared ? undefined : campaign.missing.map((item) => item.accountId))}
              disabled={campaign.busy}
              className={`flex h-10 items-center justify-center gap-2 px-4 text-sm font-semibold disabled:opacity-60 ${
                nothingPrepared
                  ? "bg-[#172033] text-white hover:bg-[#273550]"
                  : "border border-[#bfc7d1] bg-white hover:bg-[#f5f7f9]"
              }`}
            >
              <Sparkles size={16} />
              {nothingPrepared
                ? rows.length > 1 ? `Préparer les ${rows.length} rapports` : "Préparer le rapport"
                : `Préparer ${missing > 1 ? `les ${missing} rapports manquants` : "le rapport manquant"}`}
            </button>
          )}
          {!nothingPrepared && (
            <button
              onClick={() => send(selected)}
              disabled={campaign.busy || selected.length === 0}
              className="flex h-10 items-center justify-center gap-2 bg-[#172033] px-4 text-sm font-semibold text-white hover:bg-[#273550] disabled:opacity-50"
            >
              <Send size={16} />
              {selected.length === 0
                ? "Aucun rapport à envoyer"
                : allSelected
                  ? `Envoyer tous les rapports (${selected.length})`
                  : `Envoyer la sélection (${selected.length})`}
            </button>
          )}
        </div>
      </section>

      {(preparing > 0 || sending > 0) && (
        <div role="status" className="mt-4 flex items-center gap-3 border border-[#cfe0ee] bg-[#f3f8fc] px-4 py-3 text-sm text-[#1d5f8f]">
          <LoaderCircle size={17} className="shrink-0 animate-spin" />
          {preparing > 0
            ? `Préparation en cours : ${campaign.items.length - preparing}/${campaign.items.length} ${campaign.items.length > 1 ? "rapports prêts" : "rapport prêt"}. Les statistiques et analyses sont générées compte par compte, vous pouvez quitter la page.`
            : `Envoi en cours : ${sending} rapport${sending > 1 ? "s" : ""} restant${sending > 1 ? "s" : ""}.`}
        </div>
      )}
      {notice && !campaign.busy && !sending && (
        <div role="status" className="mt-4 flex items-center gap-3 border border-[#cfe8d8] bg-[#f3fbf6] px-4 py-3 text-sm text-[#176b3d]">
          <Check size={17} className="shrink-0" />
          Envoi terminé. Les rapports envoyés sont marqués ci-dessous, et un récapitulatif vous a été envoyé par e-mail.
        </div>
      )}
      {error && <Alert>{error}</Alert>}

      {rows.length === 0 ? (
        <Placeholder>
          <b>Aucun compte Instagram</b>
          <p className="mt-1">Ajoutez vos clients depuis « Paramètres comptes ».</p>
        </Placeholder>
      ) : nothingPrepared && !campaign.busy ? (
        <Placeholder>
          <div className="mx-auto mb-4 grid size-12 place-items-center rounded-full bg-[#eef5fa] text-[#238bd0]">
            <Mail size={22} />
          </div>
          <b>Les rapports de {label.toLowerCase()} ne sont pas encore préparés</b>
          <p className="mx-auto mt-1 max-w-md">
            La préparation récupère les statistiques de chaque compte et rédige l’analyse IA. Rien n’est envoyé
            avant votre validation.
          </p>
        </Placeholder>
      ) : (
        <div className="mt-6 border border-[#dfe3e8] bg-white">
          <div className={`hidden items-center border-b border-[#e5e9ef] bg-[#f8f9fb] px-6 py-2.5 text-[11px] font-bold uppercase tracking-wider text-[#7a8494] xl:grid xl:gap-x-4 ${TABLE_COLUMNS}`}>
            <SelectAll total={sendable.length} selected={selected.length} disabled={campaign.busy} onChange={toggleAll} />
            <span>Compte</span>
            <span />
          </div>
          {/* Small screens have no header row: select-all gets its own line. */}
          <label className="flex items-center gap-3 border-b border-[#e5e9ef] bg-[#f8f9fb] px-4 py-3 text-sm font-semibold sm:px-6 xl:hidden">
            <SelectAll total={sendable.length} selected={selected.length} disabled={campaign.busy} onChange={toggleAll} />
            Tout sélectionner ({sendable.length})
          </label>
          <ul className="divide-y divide-[#e5e9ef]">
          {rows.map((row) => {
            const problem = sendProblem(row);
            const canSend = !problem;
            const busy = campaign.busy;
            return (
              <li
                key={row.accountId}
                className={`grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-3 px-4 py-4 sm:px-6 xl:items-center ${TABLE_COLUMNS}`}
              >
                <input
                  type="checkbox"
                  aria-label={`Inclure @${row.username}`}
                  checked={canSend && !excluded.has(row.accountId)}
                  disabled={!canSend || busy}
                  onChange={() => toggle(row.accountId)}
                  className="mt-1 size-4 accent-[#172033] xl:mt-0"
                />
                <div className="min-w-0">
                  <b className="block truncate text-sm">@{row.username}</b>
                  <span className={`mt-0.5 flex items-center gap-1.5 truncate text-sm ${row.recipient ? "text-[#536074]" : "text-[#a82c35]"}`}>
                    <Mail size={13} className="shrink-0" />
                    <span className="truncate">{row.recipient || "Aucune adresse e-mail"}</span>
                  </span>
                </div>
                <div className="col-start-2 min-w-0">
                  <StatusBadge row={row} problem={problem} />
                </div>

                <ReportActions
                  row={row}
                  busy={busy}
                  previewing={previewing === row.accountId}
                  downloading={downloading === row.accountId}
                  onPreview={() => void preview(row.accountId)}
                  onDownload={() => void download(row)}
                  onEdit={(item, kind) => setEditing({ item, kind })}
                  onPrepare={() => void run("prepare", [row.accountId])}
                  onSend={() => send([row])}
                  onResend={resend}
                  className="col-span-2 sm:col-span-1 sm:col-start-2 xl:col-start-3 xl:row-span-2 xl:row-start-1"
                />
              </li>
            );
          })}
          </ul>
        </div>
      )}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto max-w-[1400px]">{children}</div>;
}

function Counter({ value, label, color }: { value: number; label: string; color: string }) {
  return (
    <span className="text-[#687386]">
      <b className="mr-1 text-base" style={{ color }}>
        {value}
      </b>
      {label}
    </span>
  );
}

function StatusBadge({ row, problem }: { row: Row; problem: string | null }) {
  const badge = (className: string, icon: React.ReactNode, text: string, detail?: string | null) => (
    <div>
      <span className={`inline-flex items-center gap-1.5 px-2 py-1 text-xs font-semibold ${className}`}>
        {icon}
        {text}
      </span>
      {detail && <p className="mt-1 text-xs leading-5 text-[#687386]">{detail}</p>}
    </div>
  );
  switch (row.status) {
    case "missing":
      return badge("bg-[#eef1f5] text-[#536074]", null, "Non préparé");
    case "preparing":
      return badge("bg-[#eaf3fb] text-[#1d5f8f]", <LoaderCircle size={12} className="animate-spin" />, "Préparation…");
    case "sending":
      return badge("bg-[#eaf3fb] text-[#1d5f8f]", <LoaderCircle size={12} className="animate-spin" />, "Envoi…");
    case "error":
      return badge("bg-[#fdeeee] text-[#a82c35]", <CircleAlert size={12} />, "Erreur", row.issue);
    case "sent":
      return badge(
        "bg-[#eef1f5] text-[#172033]",
        <Check size={12} />,
        `Envoyé le ${row.sentAt ? sentFormatter.format(new Date(row.sentAt)) : "—"}`,
        // A failed resend, or an address changed since: say where the report actually went.
        row.issue ?? (row.sentTo && row.sentTo !== row.recipient ? `Envoyé à ${row.sentTo}` : null),
      );
    default:
      return problem || row.issue
        ? badge("bg-[#fff4e0] text-[#8a5300]", <TriangleAlert size={12} />, "À vérifier", row.issue ?? problem)
        : badge("bg-[#e7f6ec] text-[#176b3d]", <Check size={12} />, "Prêt à envoyer");
  }
}

/** Header checkbox: checked when every sendable report is selected, dashed when only some are. */
function SelectAll({
  total,
  selected,
  disabled,
  onChange,
}: {
  total: number;
  selected: number;
  disabled: boolean;
  onChange: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (input.current) input.current.indeterminate = selected > 0 && selected < total;
  }, [selected, total]);
  return (
    <input
      ref={input}
      type="checkbox"
      aria-label="Tout sélectionner"
      checked={total > 0 && selected === total}
      disabled={disabled || total === 0}
      onChange={onChange}
      className="size-4 accent-[#172033]"
    />
  );
}

function RowButton({ children, className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...props}
      className={`flex h-10 min-w-0 items-center justify-center gap-1.5 whitespace-nowrap border border-[#cfd5dd] bg-white px-3 text-xs font-semibold hover:bg-[#f5f7f9] disabled:opacity-50 sm:h-9 sm:justify-start ${className ?? ""}`}
    >
      {children}
    </button>
  );
}

function Alert({ children }: { children: React.ReactNode }) {
  return (
    <div role="alert" className="mt-4 flex gap-3 border border-[#efc6c8] bg-[#fff7f7] px-4 py-3 text-sm text-[#a82c35]">
      <TriangleAlert size={19} className="shrink-0" />
      {children}
    </div>
  );
}

function Placeholder({ children }: { children: React.ReactNode }) {
  return (
    <div className="mt-6 grid min-h-[320px] place-items-center border border-dashed border-[#cfd5dd] bg-white px-6 text-center text-sm text-[#687386]">
      <div>{children}</div>
    </div>
  );
}

function EditDialog({
  month,
  item,
  kind,
  onClose,
  onSaved,
}: {
  month: string;
  item: Item;
  kind: "pdf" | "email";
  onClose: () => void;
  onSaved: () => void;
}) {
  const [recipient, setRecipient] = useState(item.recipient ?? "");
  const [subject, setSubject] = useState(item.subject);
  const [message, setMessage] = useState(item.message);
  const [analysis, setAnalysis] = useState(item.analysis);
  const [saving, setSaving] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [error, setError] = useState("");

  async function patch(body: Record<string, unknown>) {
    return readJson<{ analysis?: string }>(
      await apiFetch("/api/campaigns/report", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ month, accountId: item.accountId, ...body }),
      }),
    );
  }

  async function regenerate() {
    setRegenerating(true);
    setError("");
    try {
      const result = await patch({ regenerate: true });
      if (result.analysis) setAnalysis(result.analysis);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Analyse indisponible.");
    } finally {
      setRegenerating(false);
    }
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await patch(kind === "pdf" ? { analysis } : { recipient, subject, message });
      onSaved();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Enregistrement impossible.");
      setSaving(false);
    }
  }

  const field =
    "mt-2 w-full border border-[#cfd5dd] px-3 text-sm font-normal normal-case text-[#172033] outline-none focus:border-[#238bd0]";

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-[#172033]/35 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <form onSubmit={save} role="dialog" aria-modal="true" className="w-full max-w-2xl rounded-[6px] border border-[#dfe3e8] bg-white shadow-2xl">
        <div className="flex items-start justify-between border-b border-[#e5e9ef] p-5">
          <div>
            <h2 className="text-lg font-bold">
              {kind === "pdf" ? "Analyse du PDF" : "E-mail"} · @{item.username}
            </h2>
            <p className="mt-1 text-sm text-[#687386]">
              {monthLabel(month)} ·{" "}
              {kind === "pdf" ? "le texte apparaît en tête du rapport PDF" : "le rapport PDF est joint automatiquement"}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fermer" className="grid size-8 place-items-center text-[#687386] hover:bg-[#f1f3f5]">
            <X size={18} />
          </button>
        </div>
        <div className="space-y-5 p-5">
          {kind === "email" ? (
            <>
              <label className="block text-xs font-semibold uppercase text-[#687386]">
                Destinataire
                <input
                  type="email"
                  value={recipient}
                  onChange={(event) => setRecipient(event.target.value)}
                  required
                  placeholder="client@entreprise.fr"
                  className={`${field} h-10`}
                />
              </label>
              <label className="block text-xs font-semibold uppercase text-[#687386]">
                Objet
                <input
                  value={subject}
                  onChange={(event) => setSubject(event.target.value)}
                  required
                  maxLength={180}
                  className={`${field} h-10`}
                />
              </label>
              <label className="block text-xs font-semibold uppercase text-[#687386]">
                Message
                <textarea
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                  required
                  rows={8}
                  maxLength={3000}
                  className={`${field} resize-y py-3 leading-6`}
                />
              </label>
            </>
          ) : (
            <div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold uppercase text-[#687386]">Analyse de la période</span>
                <button
                  type="button"
                  onClick={regenerate}
                  disabled={regenerating}
                  className="flex h-8 items-center gap-1.5 border border-[#cfd5dd] bg-white px-3 text-xs font-semibold hover:bg-[#f5f7f9] disabled:opacity-60"
                >
                  {regenerating ? <LoaderCircle size={13} className="animate-spin" /> : <Sparkles size={13} />}
                  Régénérer avec l’IA
                </button>
              </div>
              <textarea
                value={analysis}
                onChange={(event) => setAnalysis(event.target.value)}
                rows={9}
                maxLength={1400}
                required
                className="mt-2 w-full resize-y border border-[#dfe3e8] bg-[#fafbfc] p-4 text-sm leading-6 outline-none focus:border-[#238bd0]"
              />
            </div>
          )}
          {error && <p className="text-sm text-[#a82c35]">{error}</p>}
        </div>
        <div className="flex justify-end gap-2 border-t border-[#e5e9ef] p-4">
          <button type="button" onClick={onClose} className="h-10 px-4 text-sm font-semibold text-[#536074] hover:bg-[#f1f3f5]">
            Annuler
          </button>
          <button
            disabled={saving || regenerating}
            className="flex h-10 items-center gap-2 bg-[#172033] px-4 text-sm font-semibold text-white hover:bg-[#273550] disabled:opacity-60"
          >
            {saving ? <LoaderCircle size={15} className="animate-spin" /> : <Check size={15} />}
            Enregistrer
          </button>
        </div>
      </form>
    </div>
  );
}
