"use client";
/* eslint-disable @next/next/no-img-element -- Meta returns short-lived CDN URLs that cannot use stable Next image hosts. */

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  Camera,
  Check,
  ChevronDown,
  Download,
  ExternalLink,
  Eye,
  Heart,
  Info,
  KeyRound,
  LoaderCircle,
  Mail,
  Pencil,
  Plus,
  RefreshCw,
  Send,
  Settings,
  Sparkles,
  Trash2,
  TriangleAlert,
  Users,
  X,
} from "lucide-react";
import {
  METRICS,
  METRIC_ORDER,
  type InstagramMetric,
  type MetricData,
  type ReportData,
  type TopContent,
} from "@/lib/reporting/types";
import { formatDayMonth, formatPeriodLabel, formatPeriodShort } from "@/lib/reporting/dates";
import {
  ENGAGEMENT_DESCRIPTION,
  formatPercent,
  formatPoints,
  getEngagement,
} from "@/lib/reporting/statistics";
import { ViewsChart } from "./views-chart";
import { apiFetch, UNAUTHORIZED_EVENT } from "./api-fetch";
import { AppHeader } from "./app-header";
import { PdfPreviewDialog } from "./pdf-preview-dialog";

const number = new Intl.NumberFormat("fr-FR");
const iso = (date: Date) => date.toISOString().slice(0, 10);

function emailPeriodLabel(date: string) {
  const month = new Intl.DateTimeFormat("fr-FR", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${date}T12:00:00Z`));
  return /^[aeiouyh]/i.test(month) ? `d’${month}` : `de ${month}`;
}

type TokenRefreshNotice = {
  id: string;
  username: string;
  refreshedAt: string;
  expiresAt: string | null;
};

type CampaignSummary = {
  month: string;
  period: { start: string; end: string };
  items: Array<{ status: string; issue: string | null; recipient: string | null; analysis: string }>;
};

type PendingReports = { month: string; label: string; ready: number; toCheck: number; errors: number; total: number };

const REPORTS_POPUP_KEY = "cynes-reporting:reports-popup-later";

type ManagedAccount = {
  id: string;
  username: string;
  clientEmail: string | null;
};

class ReportFetchError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function fetchReport(
  start: string,
  end: string,
  accountId: string,
): Promise<ReportData> {
  const response = await apiFetch(
    `/api/instagram/insights?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}&accountId=${encodeURIComponent(accountId)}`,
  );
  const payload = await response.json();
  if (!response.ok)
    throw new ReportFetchError(
      response.status,
      payload.error ?? "Impossible de récupérer les statistiques.",
    );
  return payload as ReportData;
}

export function Dashboard() {
  const today = iso(new Date());
  const [start, setStart] = useState(() =>
    iso(new Date(Date.now() - 6 * 86_400_000)),
  );
  const [end, setEnd] = useState(today);
  const [report, setReport] = useState<ReportData | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState("");
  const [analysis, setAnalysis] = useState("");
  const [analysisLoading, setAnalysisLoading] = useState(false);
  const [emailOpen, setEmailOpen] = useState(false);
  const [emailLoading, setEmailLoading] = useState(false);
  const [emailRecipient, setEmailRecipient] = useState("");
  const [emailSubject, setEmailSubject] = useState("");
  const [emailMessage, setEmailMessage] = useState(
    "Bonjour,\n\nVeuillez trouver ci-joint votre rapport de performances Instagram.\n\nBien cordialement,\nL’équipe CYNES",
  );
  const [emailStatus, setEmailStatus] = useState("");
  const [accounts, setAccounts] = useState<ManagedAccount[]>([]);
  const [accountId, setAccountId] = useState("");
  const [password, setPassword] = useState("");
  const [token, setToken] = useState("");
  const [addAccountOpen, setAddAccountOpen] = useState(false);
  const [accountEmail, setAccountEmail] = useState("");
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [adminOpen, setAdminOpen] = useState(false);
  const [accountLoading, setAccountLoading] = useState(false);
  const [adminError, setAdminError] = useState("");
  const [tokenNotices, setTokenNotices] = useState<TokenRefreshNotice[]>([]);
  const [pendingReports, setPendingReports] = useState<PendingReports | null>(null);
  useEffect(
    () => () => {
      if (pdfPreviewUrl) URL.revokeObjectURL(pdfPreviewUrl);
    },
    [pdfPreviewUrl],
  );
  async function refreshAccounts() {
    const r = await apiFetch("/api/accounts");
    if (r.status === 401) {
      setAuthenticated(false);
      return;
    }
    const data = await r.json();
    setAccounts(data);
    // No account is preselected: nothing is fetched until the user picks one.
    setAccountId((current) => (data.some((account: ManagedAccount) => account.id === current) ? current : ""));
    setAuthenticated(true);
  }
  useEffect(() => {
    apiFetch("/api/accounts")
      .then(async (r) => ({ status: r.status, data: await r.json() }))
      .then(({ status, data }) => {
        if (status === 401) {
          setAuthenticated(false);
          return;
        }
        setAccounts(data);
        setAccountId((current) => (data.some((account: ManagedAccount) => account.id === current) ? current : ""));
        setAuthenticated(true);
      });
  }, []);
  // Tokens renewed in the background since the last visit (see lib/instagram/token-refresh).
  useEffect(() => {
    if (!authenticated) return;
    apiFetch("/api/accounts/token-refresh")
      .then((r) => (r.ok ? r.json() : []))
      .then((data: TokenRefreshNotice[]) => setTokenNotices(data))
      .catch(() => {
        /* The notice is informative only. */
      });
  }, [authenticated]);
  // Monthly reports prepared (on the 2nd, or by hand) but not all sent yet: point to the sending page.
  useEffect(() => {
    if (!authenticated) return;
    apiFetch("/api/campaigns")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: CampaignSummary | null) => {
        if (!data) return;
        const pending = data.items.filter((item) => item.status !== "sent");
        if (!pending.length) return;
        // "Later" hides it until the next browser session, for this month only.
        try {
          if (sessionStorage.getItem(`${REPORTS_POPUP_KEY}:${data.month}`)) return;
        } catch {
          /* Storage unavailable: show it. */
        }
        const ready = (item: CampaignSummary["items"][number]) =>
          item.status === "ready" && !item.issue && Boolean(item.recipient) && Boolean(item.analysis.trim());
        setPendingReports({
          month: data.month,
          label: formatPeriodLabel(data.period.start, data.period.end),
          ready: pending.filter(ready).length,
          toCheck: pending.filter((item) => item.status === "ready" && !ready(item)).length,
          errors: pending.filter((item) => item.status === "error").length,
          total: pending.length,
        });
      })
      .catch(() => {
        /* The banner is informative only. */
      });
  }, [authenticated]);
  function dismissTokenNotices() {
    const ids = tokenNotices.map((notice) => notice.id);
    setTokenNotices([]);
    void apiFetch("/api/accounts/token-refresh", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids }),
    });
  }
  // Session cookie expired mid-use: show the login screen instead of a bare "Votre session a expiré : reconnectez-vous.".
  useEffect(() => {
    const onUnauthorized = () => setAuthenticated(false);
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, []);
  async function login(e: React.FormEvent) {
    e.preventDefault();
    const r = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });
    if (r.ok) {
      setError("");
      await refreshAccounts();
    } else setError("Mot de passe incorrect.");
  }
  async function addAccount(e: React.FormEvent) {
    e.preventDefault();
    setAdminError("");
    setAccountLoading(true);
    const r = await apiFetch("/api/accounts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, email: accountEmail }),
    });
    const data = await r.json();
    if (!r.ok) {
      setAdminError(data.error);
      setAccountLoading(false);
      return;
    }
    setToken("");
    setAddAccountOpen(false);
    setAccountEmail("");
    await refreshAccounts();
    setAccountLoading(false);
  }
  async function updateAccountEmail(id: string, email: string) {
    const r = await apiFetch("/api/accounts", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, email }),
    });
    const data = await r.json();
    if (!r.ok)
      throw new Error(data.error ?? "Impossible de modifier l’adresse.");
    await refreshAccounts();
  }

  async function load(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      setReport(await fetchReport(start, end, accountId));
      setAnalysis("");
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Une erreur inattendue est survenue.",
      );
    } finally {
      setLoading(false);
    }
  }

  async function generateAnalysis() {
    if (!report) return "";
    setAnalysisLoading(true);
    setError("");
    try {
      const response = await apiFetch("/api/report/analysis", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(report),
      });
      const payload = await response.json();
      if (!response.ok)
        throw new Error(payload.error ?? "Impossible de générer l’analyse.");
      setAnalysis(payload.analysis);
      return payload.analysis as string;
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Impossible de générer l’analyse.",
      );
      return "";
    } finally {
      setAnalysisLoading(false);
    }
  }

  async function createPdfBlob() {
    if (!report) throw new Error("Aucun rapport chargé.");
    const reportAnalysis = analysis || (await generateAnalysis());
    const response = await apiFetch("/api/report/pdf", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ report, analysis: reportAnalysis }),
    });
    if (!response.ok) {
      const payload = await response.json();
      throw new Error(payload.error ?? "Impossible de générer le PDF.");
    }
    return response.blob();
  }

  async function download() {
    if (!report) return;
    setPdfLoading(true);
    setError("");
    try {
      const url = URL.createObjectURL(await createPdfBlob());
      const link = document.createElement("a");
      link.href = url;
      link.download = `cynes-instagram-${start}-${end}.pdf`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Une erreur inattendue est survenue.",
      );
    } finally {
      setPdfLoading(false);
    }
  }

  async function previewPdf() {
    if (!report) return;
    setPdfLoading(true);
    setError("");
    try {
      const url = URL.createObjectURL(await createPdfBlob());
      setPdfPreviewUrl((current) => {
        if (current) URL.revokeObjectURL(current);
        return url;
      });
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Impossible de générer l’aperçu.",
      );
    } finally {
      setPdfLoading(false);
    }
  }

  function openEmailDialog() {
    if (!report) return;
    setEmailRecipient(
      accounts.find((account) => account.id === accountId)?.clientEmail ?? "",
    );
    setEmailSubject(
      `Rapport Instagram @${report.account.username} - ${formatPeriodLabel(report.period.start, report.period.end)}`,
    );
    setEmailMessage(
      `Bonjour,\n\nVeuillez trouver ci-joint votre rapport de performances Instagram pour le mois ${emailPeriodLabel(report.period.end)}.\n\nBien cordialement,\nL’équipe CYNES`,
    );
    setEmailStatus("");
    setEmailOpen(true);
  }

  async function sendEmail(event: React.FormEvent) {
    event.preventDefault();
    if (!report) return;
    setEmailLoading(true);
    setEmailStatus("");
    setError("");
    try {
      const reportAnalysis = analysis || (await generateAnalysis());
      const response = await apiFetch("/api/report/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          report,
          analysis: reportAnalysis,
          recipient: emailRecipient,
          subject: emailSubject,
          message: emailMessage,
        }),
      });
      const payload = await response.json();
      if (!response.ok)
        throw new Error(payload.error ?? "Impossible d’envoyer le rapport.");
      setEmailStatus(
        payload.simulated
          ? "Envoi simulé avec succès."
          : "Rapport envoyé avec succès.",
      );
    } catch (reason) {
      setEmailStatus(
        reason instanceof Error
          ? reason.message
          : "Impossible d’envoyer le rapport.",
      );
    } finally {
      setEmailLoading(false);
    }
  }

  if (authenticated === false)
    return (
      <main className="grid min-h-screen place-items-center bg-[#f4f6f8] px-5">
        <form
          onSubmit={login}
          className="w-full max-w-[390px] rounded-[6px] border border-[#dfe3e8] bg-white p-8 shadow-[0_8px_30px_rgba(23,32,51,0.08)]"
        >
          <div className="mb-7 flex items-center gap-3">
            <div className="grid size-10 place-items-center rounded bg-[#172033] font-bold text-white">
              C
            </div>
            <div>
              <h1 className="text-lg font-bold">CYNES Reporting</h1>
              <p className="text-xs text-[#687386]">Espace d’administration</p>
            </div>
          </div>
          <label className="text-xs font-semibold uppercase text-[#687386]">
            Mot de passe
            <div className="relative mt-2">
              <KeyRound
                className="absolute left-3 top-3 text-[#687386]"
                size={18}
              />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="h-11 w-full border border-[#cfd5dd] pl-10 pr-3 outline-none focus:border-[#238bd0]"
                autoFocus
                required
              />
            </div>
          </label>
          <button className="mt-4 h-11 w-full bg-[#172033] font-semibold text-white hover:bg-[#273550]">
            Se connecter
          </button>
          {error && (
            <p className="mt-4 border-l-2 border-red-500 pl-3 text-sm text-red-700">
              {error}
            </p>
          )}
        </form>
      </main>
    );
  if (authenticated === null) return <Status>Chargement…</Status>;
  return (
    <main className="min-h-screen bg-[#f4f6f8] text-[#172033]">
      <AppHeader active="/">
        <button
          onClick={() => {
            setAdminOpen(true);
            setAdminError("");
          }}
          className="flex h-9 shrink-0 items-center gap-2 border border-[#cfd5dd] bg-white px-3 text-sm font-semibold hover:bg-[#f5f7f9]"
        >
          <Settings size={16} />{" "}
          <span className="hidden sm:inline">Gérer les comptes</span>
        </button>
      </AppHeader>
      <div className="mx-auto max-w-[2400px] px-5 py-8 sm:px-8 2xl:px-12 2xl:py-6">
        {emailOpen && (
          <EmailDialog
            recipient={emailRecipient}
            subject={emailSubject}
            message={emailMessage}
            status={emailStatus}
            loading={emailLoading}
            onRecipientChange={setEmailRecipient}
            onSubjectChange={setEmailSubject}
            onMessageChange={setEmailMessage}
            onClose={() => {
              if (!emailLoading) setEmailOpen(false);
            }}
            onSubmit={sendEmail}
          />
        )}
        {pdfPreviewUrl && (
          <PdfPreviewDialog
            url={pdfPreviewUrl}
            onClose={() => setPdfPreviewUrl("")}
          />
        )}
        {adminOpen && (
          <div
            className="fixed inset-0 z-50 grid place-items-center bg-[#172033]/35 p-4"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setAdminOpen(false);
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              className="w-full max-w-2xl rounded-[6px] border border-[#dfe3e8] bg-white shadow-2xl"
            >
              <div className="flex items-start justify-between border-b border-[#e5e9ef] p-5">
                <div>
                  <h2 className="text-lg font-bold">Comptes Instagram</h2>
                  <p className="mt-1 text-sm text-[#687386]">
                    Ajoutez les profils disponibles dans les rapports.
                  </p>
                </div>
                <button
                  onClick={() => setAdminOpen(false)}
                  aria-label="Fermer"
                  className="grid size-8 place-items-center text-[#687386] hover:bg-[#f1f3f5]"
                >
                  <X size={18} />
                </button>
              </div>
              <div className="max-h-[70vh] overflow-y-auto p-5">
                <div className="grid gap-3 sm:grid-cols-2">
                  {accounts.length ? (
                    accounts.map((a) => (
                      <ManagedAccountCard
                        key={a.id}
                        account={a}
                        onEmailChange={updateAccountEmail}
                        onDelete={async () => {
                          if (!confirm(`Supprimer @${a.username} ?`)) return;
                          await apiFetch("/api/accounts", {
                            method: "DELETE",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ id: a.id }),
                          });
                          await refreshAccounts();
                        }}
                      />
                    ))
                  ) : (
                    <div className="border border-dashed border-[#cfd5dd] py-7 text-center text-sm text-[#687386]">
                      Aucun compte configuré
                    </div>
                  )}
                </div>
                <form
                  onSubmit={addAccount}
                  className="mt-5 border border-[#e5e9ef] sm:mt-6 sm:border-x-0 sm:border-b-0 sm:pt-5"
                >
                  <button
                    type="button"
                    onClick={() => setAddAccountOpen((open) => !open)}
                    aria-expanded={addAccountOpen}
                    className="flex w-full items-center gap-2 px-4 py-3 text-left font-bold hover:bg-[#f8f9fb] sm:pointer-events-none sm:mb-3 sm:p-0 sm:hover:bg-transparent"
                  >
                    <Plus size={17} />
                    <span className="flex-1">Ajouter un compte</span>
                    <ChevronDown
                      size={18}
                      className={`text-[#687386] transition-transform duration-300 ease-out sm:hidden ${addAccountOpen || !accounts.length ? "rotate-180" : ""}`}
                    />
                  </button>
                  <div
                    className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none sm:grid-rows-[1fr] sm:opacity-100 ${addAccountOpen || !accounts.length ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}
                  >
                  <div className="min-h-0 overflow-hidden">
                  <div className="border-t border-[#e5e9ef] px-4 pb-4 pt-3 sm:border-0 sm:p-0">
                  <p className="mb-4 text-xs leading-5 text-[#687386]">
                    Associez le destinataire du rapport au compte. Le token est
                    vérifié auprès de Meta puis chiffré et ne sera jamais
                    réaffiché.
                  </p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="text-xs font-semibold uppercase text-[#687386]">
                      E-mail du destinataire
                      <span className="relative mt-2 block">
                        <Mail
                          className="absolute left-3 top-3 text-[#687386]"
                          size={16}
                        />
                        <input
                          type="email"
                          value={accountEmail}
                          onChange={(e) => setAccountEmail(e.target.value)}
                          className="h-10 w-full border border-[#cfd5dd] pl-10 pr-3 text-sm font-normal normal-case text-[#172033] outline-none focus:border-[#238bd0]"
                          placeholder="client@entreprise.fr"
                          required
                        />
                      </span>
                    </label>
                    <label className="text-xs font-semibold uppercase text-[#687386]">
                      Token Instagram
                      <input
                        type="password"
                        value={token}
                        onChange={(e) => setToken(e.target.value)}
                        className="mt-2 h-10 w-full border border-[#cfd5dd] px-3 text-sm font-normal normal-case text-[#172033] outline-none focus:border-[#238bd0]"
                        placeholder="Token d’accès Instagram"
                        autoComplete="new-password"
                        required
                      />
                    </label>
                    <button
                      disabled={accountLoading}
                      className="flex h-10 items-center justify-center gap-2 bg-[#172033] px-5 font-semibold text-white disabled:opacity-60 sm:col-span-2 sm:justify-self-end"
                    >
                      {accountLoading ? (
                        <LoaderCircle className="animate-spin" size={16} />
                      ) : (
                        <Plus size={16} />
                      )}
                      Ajouter
                    </button>
                  </div>
                  {adminError && (
                    <p className="mt-3 text-sm text-[#a82c35]">{adminError}</p>
                  )}
                  </div>
                  </div>
                  </div>
                </form>
              </div>
            </div>
          </div>
        )}
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4 2xl:mb-4">
          <div>
            <h1 className="text-2xl font-bold sm:text-3xl">
              Performances Instagram
            </h1>
            <p className="mt-2 text-sm text-[#687386]">
              Analyse des performances du compte professionnel
            </p>
          </div>
          {report && !loading && (
            // Mobile: three equal buttons on one row with short labels.
            <div className="grid w-full grid-cols-3 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:gap-3">
              <button
                onClick={previewPdf}
                disabled={pdfLoading}
                className="flex h-10 items-center justify-center gap-1.5 bg-[#172033] px-2 text-sm font-semibold text-white hover:bg-[#273550] disabled:opacity-60 sm:gap-2 sm:px-4"
              >
                {pdfLoading ? (
                  <LoaderCircle size={17} className="animate-spin" />
                ) : (
                  <Eye size={17} />
                )}
                <span className="sm:hidden">Aperçu</span>
                <span className="hidden sm:inline">Aperçu du PDF</span>
              </button>
              <button
                onClick={openEmailDialog}
                className="flex h-10 items-center justify-center gap-1.5 border border-[#bfc7d1] bg-white px-2 text-sm font-semibold hover:bg-[#f5f7f9] sm:gap-2 sm:px-4"
              >
                <Mail size={17} />
                <span className="sm:hidden">E-mail</span>
                <span className="hidden sm:inline">Envoyer par e-mail</span>
              </button>
              <button
                onClick={download}
                disabled={pdfLoading}
                className="flex h-10 items-center justify-center gap-1.5 border border-[#bfc7d1] bg-white px-2 text-sm font-semibold hover:bg-[#f5f7f9] disabled:opacity-60 sm:gap-2 sm:px-4"
              >
                <Download size={17} />
                <span className="sm:hidden">PDF</span>
                <span className="hidden sm:inline">
                  {pdfLoading ? "Génération…" : "Télécharger le rapport PDF"}
                </span>
              </button>
            </div>
          )}
        </div>
        <form
          onSubmit={load}
          className="-mx-5 grid grid-cols-2 items-end gap-3 border-y border-[#dfe3e8] bg-white px-5 py-4 sm:mx-0 sm:gap-4 sm:px-5 sm:py-5 2xl:py-4 lg:grid-cols-[1.4fr_1fr_1fr_auto] lg:px-6 [&>*:first-child]:col-span-2 [&>*:last-child]:col-span-2 lg:[&>*:first-child]:col-span-1 lg:[&>*:last-child]:col-span-1"
        >
          <AccountSelect
            accounts={accounts}
            value={accountId}
            onChange={setAccountId}
          />
          <DateField
            label="Date de début"
            value={start}
            max={end}
            onChange={setStart}
          />
          <DateField
            label="Date de fin"
            value={end}
            min={start}
            max={today}
            onChange={setEnd}
          />
          <button
            disabled={loading || !accountId}
            className="flex h-11 items-center justify-center gap-2 bg-[#172033] px-5 text-sm font-semibold text-white hover:bg-[#273550] disabled:opacity-60"
          >
            <RefreshCw size={17} className={loading ? "animate-spin" : ""} />
            {loading ? "Récupération…" : "Récupérer les statistiques"}
          </button>
        </form>
        {error && (
          <div
            role="alert"
            className="mt-5 flex gap-3 border border-[#efc6c8] bg-[#fff7f7] px-4 py-3 text-sm text-[#a82c35]"
          >
            <TriangleAlert size={19} className="shrink-0" />
            {error}
          </div>
        )}
        {loading ? (
          <Status>
            <LoaderCircle className="mx-auto mb-3 animate-spin text-[#238bd0]" />
            Interrogation de l’API Instagram…
          </Status>
        ) : !report ? (
          <Status>
            <div className="mx-auto mb-4 grid size-12 place-items-center rounded-full bg-[#eef5fa] text-[#238bd0]">
              <Camera size={22} />
            </div>
            <b>{accountId ? "Aucun rapport chargé" : "Veuillez sélectionner votre compte"}</b>
            <p className="mt-1">
              {accountId
                ? "Choisissez une période puis cliquez sur « Récupérer les statistiques »."
                : "Choisissez le compte Instagram à analyser, puis la période."}
            </p>
          </Status>
        ) : (
          // Wide screens: main column (KPIs + charts) with a right sidebar
          // (AI analysis on top, top contents below). Narrow screens: one column.
          <div className="mt-6 flex flex-col gap-y-6 sm:gap-y-8 2xl:mt-5 2xl:grid 2xl:grid-cols-[minmax(0,1fr)_400px] 2xl:grid-rows-[auto_1fr] 2xl:items-start 2xl:gap-x-8 2xl:gap-y-5">
            <section className="order-2 border-l-[3px] border-[#45a7ee] bg-white px-4 py-4 shadow-[0_2px_8px_rgba(23,32,51,0.04)] sm:px-6 sm:py-5 lg:order-none 2xl:col-start-2 2xl:row-start-1 2xl:py-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Sparkles size={19} className="text-[#238bd0]" />
                  <h2 className="text-lg font-bold">Analyse de la période</h2>
                </div>
                <button
                  type="button"
                  onClick={generateAnalysis}
                  disabled={analysisLoading}
                  className="flex h-9 items-center gap-2 border border-[#cfd5dd] bg-white px-3 text-sm font-semibold hover:bg-[#f5f7f9] disabled:opacity-60"
                >
                  {analysisLoading ? (
                    <LoaderCircle size={15} className="animate-spin" />
                  ) : (
                    <Sparkles size={15} />
                  )}{" "}
                  {analysis ? "Régénérer" : "Générer avec l’IA"}
                </button>
              </div>
              {analysis ? (
                <textarea
                  value={analysis}
                  onChange={(event) => setAnalysis(event.target.value)}
                  rows={8}
                  maxLength={1400}
                  className="mt-4 w-full resize-y border border-[#dfe3e8] bg-[#fafbfc] p-4 text-base leading-7 outline-none focus:border-[#238bd0]"
                />
              ) : (
                <p className="mt-3 text-base leading-7 text-[#687386] 2xl:mt-2 2xl:text-sm 2xl:leading-6">
                  Générez un commentaire synthétique à partir des données du
                  rapport. Le texte pourra être modifié avant le téléchargement.
                </p>
              )}
            </section>
            {/* 2xl: the row is as tall as the taller column. Charts stretch to end level
                with the sidebar, but never shrink below their minimum height (no overflow). */}
            <div className="order-1 min-w-0 lg:order-none 2xl:col-start-1 2xl:row-span-2 2xl:row-start-1 2xl:flex 2xl:flex-col 2xl:self-stretch">
              <KpiOverview report={report} />
              <div className="mb-4 mt-8 flex flex-wrap items-baseline gap-x-3 gap-y-1 2xl:mb-3 2xl:mt-6">
                <h2 className="text-xl font-bold">Historique des performances</h2>
                <p className="text-sm italic text-[#687386]">
                  Mensuel depuis juillet 2026 · … mois en cours
                </p>
              </div>
              <section className="grid gap-2 sm:gap-4 lg:grid-cols-2 2xl:min-h-0 2xl:flex-1 2xl:grid-cols-3 2xl:grid-rows-2">
                {METRIC_ORDER.filter((metric) => report.metrics?.[metric]).map(
                  (metric) => (
                    <MetricPanel
                      key={metric}
                      metric={metric}
                      data={report.metrics[metric]}
                      previousPeriod={report.previousPeriod}
                      history={report.history?.[metric] ?? []}
                    />
                  ),
                )}
              </section>
            </div>
            <div className="order-3 lg:order-none 2xl:col-start-2 2xl:row-start-2 2xl:self-stretch">
              <TopContentSection
                items={report.topContent ?? []}
                period={report.period}
              />
            </div>
          </div>
        )}
      </div>
      {pendingReports && (
        <ReportsReadyDialog
          reports={pendingReports}
          onLater={() => {
            try {
              sessionStorage.setItem(`${REPORTS_POPUP_KEY}:${pendingReports.month}`, "1");
            } catch {
              /* Storage unavailable: it will show again next time. */
            }
            setPendingReports(null);
          }}
        />
      )}
      {tokenNotices.length > 0 && (
        <TokenRefreshToast
          notices={tokenNotices}
          onClose={dismissTokenNotices}
        />
      )}
    </main>
  );
}

function ReportsReadyDialog({ reports, onLater }: { reports: PendingReports; onLater: () => void }) {
  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") onLater();
    };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [onLater]);
  const month = reports.label.toLowerCase();
  const stats = [
    { value: reports.ready, label: reports.ready > 1 ? "Prêts" : "Prêt", color: "#178153" },
    { value: reports.toCheck, label: "À vérifier", color: "#b26a00" },
    { value: reports.errors, label: reports.errors > 1 ? "Erreurs" : "Erreur", color: "#a82c35" },
  ];
  return (
    // Closed only with the cross, "Later" or Escape: a click beside it does nothing.
    <div className="fixed inset-0 z-50 grid place-items-center bg-[#172033]/45 p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="reports-ready-title" className="relative w-full max-w-md overflow-hidden rounded-[8px] bg-white shadow-2xl">
        <div className="h-1 bg-[#45a7ee]" />
        <button
          type="button"
          onClick={onLater}
          aria-label="Fermer"
          className="absolute right-3 top-4 grid size-9 place-items-center text-[#687386] hover:bg-[#f1f3f5] hover:text-[#172033]"
        >
          <X size={19} />
        </button>
        <div className="p-6 sm:p-7">
          <div className="grid size-12 place-items-center rounded-full bg-[#eef5fa] text-[#238bd0]">
            <Send size={22} />
          </div>
          <h2 id="reports-ready-title" className="mt-4 text-xl font-bold">
            {reports.total > 1 ? `Vos ${reports.total} rapports` : "Votre rapport"} de {month}{" "}
            {reports.total > 1 ? "sont prêts" : "est prêt"}
          </h2>
          <p className="mt-2 text-sm leading-6 text-[#5b6472]">
            {reports.total > 1 ? "Relisez-les puis envoyez-les" : "Relisez-le puis envoyez-le"} à vos clients. Rien n’est
            parti sans votre validation.
          </p>
          <div className="mt-5 grid grid-cols-3 gap-2">
            {stats.map((stat) => (
              <div key={stat.label} className="rounded-[6px] border border-[#e5e9ef] bg-[#fafbfc] px-2 py-3 text-center">
                <div className="text-2xl font-bold" style={{ color: stat.value ? stat.color : "#a3abb8" }}>
                  {stat.value}
                </div>
                <div className="mt-0.5 text-[11px] font-semibold uppercase tracking-wide text-[#687386]">{stat.label}</div>
              </div>
            ))}
          </div>
          <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onLater}
              className="h-11 px-4 text-sm font-semibold text-[#536074] hover:bg-[#f1f3f5]"
            >
              Plus tard
            </button>
            <Link
              href="/envois"
              autoFocus
              className="flex h-11 items-center justify-center gap-2 bg-[#172033] px-5 text-sm font-semibold text-white hover:bg-[#273550]"
            >
              Voir les rapports
              <ArrowRight size={16} />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

function TokenRefreshToast({
  notices,
  onClose,
}: {
  notices: TokenRefreshNotice[];
  onClose: () => void;
}) {
  return (
    <div
      role="status"
      className="fixed inset-x-4 bottom-4 z-50 border border-[#cfe8d8] bg-white p-4 shadow-lg sm:inset-x-auto sm:right-6 sm:bottom-6 sm:w-[320px]"
    >
      <div className="flex items-start gap-3">
        <div className="grid size-8 shrink-0 place-items-center rounded-full bg-[#e7f6ec] text-[#1f8a4c]">
          <KeyRound size={16} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold">
            {notices.length > 1
              ? "Tokens Instagram renouvelés"
              : "Token Instagram renouvelé"}
          </p>
          <ul className="mt-1 space-y-1 text-sm text-[#5b6472]">
            {notices.map((notice) => (
              <li key={notice.id}>
                <span className="font-semibold text-[#172033]">
                  @{notice.username}
                </span>
              </li>
            ))}
          </ul>
        </div>
        <button
          onClick={onClose}
          aria-label="Fermer"
          className="grid size-7 shrink-0 place-items-center text-[#7a8494] hover:text-[#172033]"
        >
          <X size={16} />
        </button>
      </div>
    </div>
  );
}

function ManagedAccountCard({
  account,
  onEmailChange,
  onDelete,
}: {
  account: ManagedAccount;
  onEmailChange: (id: string, email: string) => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  const [editing, setEditing] = useState(!account.clientEmail);
  const [email, setEmail] = useState(account.clientEmail ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    setSaving(true);
    setError("");
    try {
      await onEmailChange(account.id, email);
      setEditing(false);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Impossible de modifier l’adresse.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <article className="rounded-[6px] border border-[#dfe3e8] bg-[#fafbfc] p-4">
      <div className="flex items-start gap-3">
        <div className="grid size-10 shrink-0 place-items-center rounded-full bg-[#f7e9f0] text-[#c52b72]">
          <Camera size={18} />
        </div>
        <div className="min-w-0 flex-1">
          <b className="block truncate text-sm">@{account.username}</b>
          <span className="mt-1 inline-flex items-center gap-1 text-[11px] text-[#178153]">
            <Check size={12} />
            Token sécurisé
          </span>
        </div>
        <button
          type="button"
          title="Supprimer"
          aria-label={`Supprimer @${account.username}`}
          className="grid size-8 shrink-0 place-items-center text-[#a82c35] hover:bg-red-50"
          onClick={onDelete}
        >
          <Trash2 size={16} />
        </button>
      </div>
      <div className="mt-4 border-t border-[#e5e9ef] pt-3">
        {editing ? (
          <div>
            <label className="text-[11px] font-semibold uppercase text-[#687386]">
              E-mail des rapports
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="mt-2 h-9 w-full border border-[#cfd5dd] bg-white px-3 text-sm font-normal normal-case text-[#172033] outline-none focus:border-[#238bd0]"
                placeholder="client@entreprise.fr"
              />
            </label>
            <div className="mt-2 flex justify-end gap-2">
              {account.clientEmail && (
                <button
                  type="button"
                  onClick={() => {
                    setEmail(account.clientEmail ?? "");
                    setEditing(false);
                    setError("");
                  }}
                  className="h-8 px-3 text-xs font-semibold text-[#687386] hover:bg-[#eef1f4]"
                >
                  Annuler
                </button>
              )}
              <button
                type="button"
                onClick={save}
                disabled={saving || !email}
                className="flex h-8 items-center gap-1.5 bg-[#172033] px-3 text-xs font-semibold text-white disabled:opacity-50"
              >
                {saving ? (
                  <LoaderCircle size={13} className="animate-spin" />
                ) : (
                  <Check size={13} />
                )}
                Enregistrer
              </button>
            </div>
            {error && <p className="mt-2 text-xs text-[#a82c35]">{error}</p>}
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <Mail size={15} className="shrink-0 text-[#687386]" />
            <span className="min-w-0 flex-1 truncate text-sm text-[#384456]">
              {account.clientEmail}
            </span>
            <button
              type="button"
              title="Modifier l’adresse"
              onClick={() => setEditing(true)}
              className="grid size-8 shrink-0 place-items-center text-[#536074] hover:bg-[#eef1f4]"
            >
              <Pencil size={14} />
            </button>
          </div>
        )}
      </div>
    </article>
  );
}

function EmailDialog({
  recipient,
  subject,
  message,
  status,
  loading,
  onRecipientChange,
  onSubjectChange,
  onMessageChange,
  onClose,
  onSubmit,
}: {
  recipient: string;
  subject: string;
  message: string;
  status: string;
  loading: boolean;
  onRecipientChange: (value: string) => void;
  onSubjectChange: (value: string) => void;
  onMessageChange: (value: string) => void;
  onClose: () => void;
  onSubmit: (event: React.FormEvent) => void;
}) {
  const simulated = status === "Envoi simulé avec succès.";
  const sent = simulated || status === "Rapport envoyé avec succès.";

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-[#172033]/40 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={onSubmit}
        role="dialog"
        aria-modal="true"
        className="w-full max-w-xl rounded-[6px] border border-[#dfe3e8] bg-white shadow-2xl"
      >
        {sent ? (
          <div className="relative flex min-h-80 flex-col items-center justify-center px-8 py-12 text-center">
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer"
              className="absolute right-4 top-4 grid size-8 place-items-center text-[#687386] hover:bg-[#f1f3f5]"
            >
              <X size={18} />
            </button>
            <div className="grid size-16 place-items-center rounded-full bg-[#eaf8f1] text-[#16835b]">
              <Check size={34} strokeWidth={2.5} />
            </div>
            <h2 className="mt-5 text-xl font-bold">
              {simulated ? "Envoi simulé" : "Rapport envoyé"}
            </h2>
            <p className="mt-2 max-w-sm text-sm leading-6 text-[#687386]">
              {simulated
                ? `Le parcours fonctionne correctement. Aucun e-mail réel n’a été envoyé à ${recipient}.`
                : `L’e-mail et le rapport PDF ont bien été envoyés à ${recipient}.`}
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-7 h-10 bg-[#172033] px-6 text-sm font-semibold text-white hover:bg-[#273550]"
            >
              Fermer
            </button>
          </div>
        ) : (
          <>
        <div className="flex items-start justify-between border-b border-[#e5e9ef] p-5">
          <div className="flex gap-3">
            <div className="grid size-10 place-items-center rounded-full bg-[#eef5fa] text-[#238bd0]">
              <Mail size={19} />
            </div>
            <div>
              <h2 className="text-lg font-bold">Envoyer le rapport</h2>
              <p className="mt-1 text-sm text-[#687386]">
                Le rapport PDF sera joint automatiquement.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            aria-label="Fermer"
            className="grid size-8 place-items-center text-[#687386] hover:bg-[#f1f3f5]"
          >
            <X size={18} />
          </button>
        </div>
        <div className="space-y-4 p-5">
          <label className="block text-xs font-semibold uppercase text-[#687386]">
            Destinataire
            <input
              type="email"
              value={recipient}
              onChange={(event) => onRecipientChange(event.target.value)}
              placeholder="client@entreprise.fr"
              required
              className="mt-2 h-11 w-full border border-[#cfd5dd] px-3 text-sm font-normal normal-case text-[#172033] outline-none focus:border-[#238bd0]"
            />
          </label>
          <label className="block text-xs font-semibold uppercase text-[#687386]">
            Objet
            <input
              value={subject}
              onChange={(event) => onSubjectChange(event.target.value)}
              maxLength={180}
              required
              className="mt-2 h-11 w-full border border-[#cfd5dd] px-3 text-sm font-normal normal-case text-[#172033] outline-none focus:border-[#238bd0]"
            />
          </label>
          <label className="block text-xs font-semibold uppercase text-[#687386]">
            Message
            <textarea
              value={message}
              onChange={(event) => onMessageChange(event.target.value)}
              rows={6}
              maxLength={3000}
              className="mt-2 w-full resize-y border border-[#cfd5dd] p-3 text-sm font-normal normal-case leading-6 text-[#172033] outline-none focus:border-[#238bd0]"
            />
          </label>
          {status && (
            <div
              className="border border-[#efc6c8] bg-[#fff7f7] px-4 py-3 text-sm text-[#a82c35]"
            >
              {status}
            </div>
          )}
        </div>
        <div className="flex justify-end gap-3 border-t border-[#e5e9ef] px-5 py-4">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="h-10 border border-[#cfd5dd] bg-white px-4 text-sm font-semibold hover:bg-[#f5f7f9]"
          >
            Annuler
          </button>
          <button
            disabled={loading}
            className="flex h-10 items-center gap-2 bg-[#172033] px-5 text-sm font-semibold text-white hover:bg-[#273550] disabled:opacity-60"
          >
            {loading ? (
              <LoaderCircle size={17} className="animate-spin" />
            ) : (
              <Send size={17} />
            )}{" "}
            {loading ? "Envoi…" : "Envoyer"}
          </button>
        </div>
          </>
        )}
      </form>
    </div>
  );
}

function KpiOverview({ report }: { report: ReportData }) {
  const periodLabel = formatPeriodLabel(report.period.start, report.period.end);
  const followersCount = report.account?.followersCount;
  const hasFollowersCount =
    typeof followersCount === "number" && Number.isFinite(followersCount);
  const engagement = getEngagement(report);
  return (
    <section>
      <div className="mb-4 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="text-xl font-bold">Vue d’ensemble</h2>
        <p className="text-sm italic text-[#687386]">{periodLabel}</p>
      </div>
      <div className="grid gap-2 sm:gap-3 lg:grid-cols-[minmax(220px,1fr)_3fr] 2xl:grid-cols-8">
        {/* Followers and engagement rate: side by side on phones, stacked next to the
            metric grid on laptops, and part of the single 8-column row from 2xl. */}
        <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-1 2xl:contents">
        <article className="flex flex-col gap-0.5 rounded-[6px] border border-[#172033] bg-[#172033] p-2.5 text-white shadow-[0_2px_8px_rgba(23,32,51,0.12)] sm:min-h-32 sm:p-4 lg:min-h-0 2xl:min-h-28">
          <div className="flex items-center gap-1.5 truncate text-xs font-medium text-white/75 sm:text-sm [&_button]:text-white/75">
            Followers au total
            <InfoPopover
              label="Followers au total"
              description="Le nombre total de comptes qui suivent actuellement votre compte Instagram. Cette valeur est une photographie au moment de la récupération."
            />
          </div>
          <div className="mt-1 text-lg font-bold sm:my-3 sm:text-3xl lg:my-2 lg:text-2xl">
            {hasFollowersCount ? number.format(followersCount) : "Indisponible"}
          </div>
          <div className="truncate text-[11px] italic text-white/60 sm:mt-auto sm:text-xs">
            Total au {formatDayMonth(report.period.end)}
          </div>
        </article>
        <article className="flex flex-col gap-0.5 rounded-[6px] border border-[#d6dce6] bg-[#edf0f5] p-2.5 shadow-[0_2px_8px_rgba(23,32,51,0.05)] sm:min-h-32 sm:p-4 lg:min-h-0 2xl:min-h-28">
          <div className="flex items-center gap-1.5 truncate text-xs font-medium text-[#56627a] sm:text-sm">
            Taux d’engagement
            <InfoPopover
              label="Taux d’engagement"
              description={ENGAGEMENT_DESCRIPTION}
            />
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 sm:my-3 lg:my-2">
            <div className="text-lg font-bold sm:text-3xl lg:text-2xl">
              {engagement.rate === null ? "—" : formatPercent(engagement.rate)}
            </div>
            {engagement.delta !== null && (
              <div
                className={`flex items-center gap-0.5 text-[11px] font-bold sm:text-xs ${engagement.delta >= 0 ? "text-[#178153]" : "text-[#c03c44]"}`}
              >
                {engagement.delta >= 0 ? (
                  <ArrowUpRight size={14} />
                ) : (
                  <ArrowDownRight size={14} />
                )}
                {formatPoints(engagement.delta)}
              </div>
            )}
          </div>
        </article>
        </div>
        {/* From 2xl the six metric cards join the two cards above on a single 8-column row. */}
        <div className="grid grid-cols-3 gap-2 sm:gap-3 2xl:contents">
          {METRIC_ORDER.map((metric) => {
            const data = report.metrics[metric];
            if (!data) return null;
            const variation = data.evolution;
            return (
              <article
                key={metric}
                className="rounded-[6px] border border-[#dfe3e8] bg-white p-2.5 shadow-[0_2px_8px_rgba(23,32,51,0.05)] sm:min-h-24 sm:p-4"
              >
                <div className="truncate text-xs font-medium leading-tight text-[#687386] sm:text-sm">
                  <span className="sm:hidden">{METRICS[metric].shortLabel}</span>
                  <span className="hidden sm:inline">{METRICS[metric].label}</span>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 sm:mt-3 sm:gap-y-1">
                  <div className="text-lg font-bold sm:text-2xl">
                    {data.total === null ? "—" : number.format(data.total)}
                  </div>
                  {variation !== null ? (
                    <div
                      className={`flex items-center gap-0.5 text-[11px] font-bold sm:text-xs ${variation >= 0 ? "text-[#178153]" : "text-[#c03c44]"}`}
                    >
                      {variation >= 0 ? (
                        <ArrowUpRight size={14} />
                      ) : (
                        <ArrowDownRight size={14} />
                      )}{" "}
                      {variation >= 0 ? "+" : ""}
                      {variation.toFixed(1).replace(".", ",")} %
                    </div>
                  ) : (
                    <div className="text-[11px] italic text-[#7b8493]">
                      Évolution indisponible
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function MetricPanel({
  metric,
  data,
  previousPeriod,
  history,
}: {
  metric: InstagramMetric;
  data: MetricData;
  previousPeriod: ReportData["previousPeriod"];
  history: ReportData["history"][InstagramMetric];
}) {
  const definition = METRICS[metric];
  const variation = data.evolution;
  const unavailable = data.daily.filter((item) => item.value === null).length;
  // Phones: collapsed accordion (header with total stays visible). From sm: always open.
  const [open, setOpen] = useState(false);
  const body = open ? "block" : "hidden sm:block";
  const total = data.total === null ? "Indisponible" : number.format(data.total);
  const variationColor =
    variation === null
      ? "text-[#687386]"
      : variation >= 0
        ? "text-[#178153]"
        : "text-[#c03c44]";
  const variationText =
    variation === null
      ? "Évolution indisponible"
      : `${variation >= 0 ? "+" : ""}${variation.toFixed(1).replace(".", ",")} %`;
  const VariationIcon =
    variation === null ? null : variation >= 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <article className="border border-[#dfe3e8] bg-white 2xl:flex 2xl:min-h-0 2xl:flex-col">
      {/* Phones: single-row accordion header. */}
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className={`flex w-full items-center gap-2 border-[#e5e9ef] px-3 py-2.5 text-left sm:hidden ${open ? "border-b" : ""}`}
      >
        <span className="min-w-0 truncate text-sm font-bold">
          {definition.shortLabel}
        </span>
        <span className="ml-auto shrink-0 text-base font-semibold">{total}</span>
        <span
          className={`flex w-[4.75rem] shrink-0 items-center justify-end text-xs font-semibold ${variationColor}`}
        >
          {VariationIcon && <VariationIcon size={14} />}
          {variation === null ? "—" : variationText}
        </span>
        <span className="shrink-0 text-[11px] italic text-[#7b8493]">
          vs {formatPeriodShort(previousPeriod.start, previousPeriod.end)}
        </span>
        <ChevronDown
          size={17}
          className={`shrink-0 text-[#687386] transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>
      <div className="hidden border-b border-[#e5e9ef] px-6 py-5 sm:block 2xl:py-4">
        <div className="flex items-center gap-1.5">
          <h2 className="text-base font-bold">{definition.label}</h2>
          <InfoPopover
            label={definition.label}
            description={definition.description}
          />
        </div>
        <div className="mt-5 flex flex-wrap items-end gap-x-3 gap-y-1 2xl:mt-3">
          <div className="text-4xl font-medium 2xl:text-3xl">{total}</div>
          <div
            className={`mb-1 flex items-center gap-1 text-sm font-semibold ${variationColor}`}
          >
            {VariationIcon && <VariationIcon size={17} />} {variationText}
          </div>
          <p className="mb-1 text-xs italic text-[#7b8493]">
            par rapport à{" "}
            {formatPeriodLabel(previousPeriod.start, previousPeriod.end)}
          </p>
        </div>
      </div>
      <div className={`px-1 py-3 sm:px-4 sm:py-5 2xl:min-h-0 2xl:flex-1 2xl:py-3 ${body}`}>
        <ViewsChart data={history} label={definition.label} />
      </div>
      {(unavailable > 0 || data.consistency.status === "mismatch") && (
        <div className={`border-t border-[#e5e9ef] bg-[#fffaf0] px-4 py-2.5 text-xs text-[#765a19] sm:px-5 sm:py-3 ${body}`}>
          {data.consistency.status === "mismatch"
            ? `Écart détecté : la somme quotidienne (${number.format(data.consistency.dailySum ?? 0)}) diffère du total Meta.`
            : `${unavailable} journée(s) indisponible(s) : la cohérence ne peut pas être vérifiée.`}
        </div>
      )}
    </article>
  );
}

function TopContentSection({
  items,
  period,
}: {
  items: TopContent[];
  period: ReportData["period"];
}) {
  const date = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium" });
  return (
    // 2xl: fills the sidebar row so the last card ends level with the charts.
    <section className="2xl:flex 2xl:h-full 2xl:flex-col">
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 2xl:mb-3">
        <div className="flex items-center gap-1.5">
          <h2 className="text-xl font-bold">Top contenus</h2>
          <InfoPopover
            label="Top contenus"
            description="Les trois publications, carrousels ou Reels publiés pendant la période sélectionnée qui comptent actuellement le plus de vues. Les statistiques correspondent au cumul depuis leur publication."
          />
        </div>
        <span className="text-sm italic text-[#687386]">
          {formatPeriodLabel(period.start, period.end)}
        </span>
      </div>
      {items.length ? (
        // Phones and sidebar (2xl): compact cards, thumbnail on the left. At 2xl the
        // thumbnail is absolutely positioned so vertical Reel covers fill the card
        // instead of setting its height.
        <div className="grid gap-2 sm:gap-4 lg:grid-cols-3 2xl:flex-1 2xl:auto-rows-fr 2xl:grid-cols-1 2xl:gap-3">
          {items.map((item, index) => (
            <article
              key={item.id}
              className="overflow-hidden rounded-[6px] border border-[#dfe3e8] bg-white shadow-[0_3px_12px_rgba(23,32,51,0.06)] max-sm:flex 2xl:relative 2xl:pl-32"
            >
              {item.imageUrl ? (
                <img
                  src={item.imageUrl}
                  alt={`Aperçu du contenu ${index + 1}`}
                  className="aspect-[4/3] w-full bg-[#eef1f4] object-cover max-sm:m-3 max-sm:mr-0 max-sm:aspect-square max-sm:w-20 max-sm:shrink-0 max-sm:self-start max-sm:rounded-[4px] 2xl:absolute 2xl:inset-y-0 2xl:left-0 2xl:aspect-auto 2xl:h-full 2xl:w-32"
                />
              ) : (
                <div className="grid aspect-[4/3] place-items-center bg-[#eef1f4] text-xs text-[#7b8493] max-sm:m-3 max-sm:mr-0 max-sm:aspect-square max-sm:w-20 max-sm:shrink-0 max-sm:self-start max-sm:px-1 max-sm:text-center 2xl:absolute 2xl:inset-y-0 2xl:left-0 2xl:aspect-auto 2xl:h-full 2xl:w-32">
                  Aperçu indisponible
                </div>
              )}
              <div className="min-w-0 flex-1 p-3 sm:p-5 2xl:p-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-bold uppercase text-[#687386]">
                    #{index + 1} · {item.type}
                  </span>
                  <a
                    href={item.permalink}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="Ouvrir sur Instagram"
                    className="text-[#536074] hover:text-[#172033]"
                  >
                    <ExternalLink size={17} />
                  </a>
                </div>
                <div className="mt-0.5 text-[11px] text-[#7b8493] sm:mt-2 sm:text-xs 2xl:mt-1">
                  Publié le {date.format(new Date(item.publishedAt))}
                </div>
                <p className="mt-1.5 line-clamp-2 text-xs leading-4 text-[#384456] sm:mt-3 sm:min-h-10 sm:text-sm sm:leading-5 2xl:mt-1.5">
                  {item.caption || "Sans légende"}
                </p>
                <div className="mt-2 grid grid-cols-3 gap-2 border-t border-[#e5e9ef] pt-2 sm:mt-5 sm:pt-4 2xl:mt-2 2xl:pt-2">
                  <ContentStat
                    icon={<Eye size={15} />}
                    label="Vues"
                    value={item.views}
                  />
                  <ContentStat
                    icon={<Users size={15} />}
                    label="Couverture"
                    value={item.reach}
                  />
                  <ContentStat
                    icon={<Heart size={15} />}
                    label="Interactions"
                    value={item.interactions}
                  />
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="rounded-[6px] border border-[#dfe3e8] bg-white px-6 py-12 text-center text-sm text-[#687386] shadow-[0_3px_12px_rgba(23,32,51,0.06)]">
          Aucune publication ni aucun Reel disponible sur cette période.
        </div>
      )}
    </section>
  );
}

function ContentStat({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: number | null;
}) {
  return (
    <div>
      <div className="flex items-center gap-1 text-[#687386]">
        {icon}
        <span className="text-[10px]">{label}</span>
      </div>
      <div className="mt-1 text-sm font-bold">
        {value === null ? "—" : number.format(value)}
      </div>
    </div>
  );
}

function InfoPopover({
  label,
  description,
}: {
  label: string;
  description: string;
}) {
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  return (
    <div ref={container} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label={`Définition : ${label}`}
        aria-expanded={open}
        className="grid place-items-center text-[#506070]"
      >
        <Info size={15} />
      </button>
      {open && (
        <div
          role="tooltip"
          className="absolute left-1/2 top-6 z-20 w-[min(310px,calc(100vw-64px))] -translate-x-1/2 border border-[#d5dbe3] bg-white p-4 text-sm font-normal leading-5 text-[#384456] shadow-lg"
        >
          {description}
        </div>
      )}
    </div>
  );
}

function AccountSelect({
  accounts,
  value,
  onChange,
}: {
  accounts: ManagedAccount[];
  value: string;
  onChange: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const selected = accounts.find((account) => account.id === value);

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return (
    <div ref={container} className="relative">
      <span className="mb-2 block text-xs font-semibold uppercase text-[#687386]">
        Compte Instagram
      </span>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className={`flex h-11 w-full items-center gap-3 border bg-white px-2 text-left outline-none ${open ? "border-[#238bd0] ring-1 ring-[#238bd0]" : "border-[#cfd5dd]"}`}
      >
        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[#f7e9f0] text-[#c52b72]">
          <Camera size={15} />
        </span>
        <span
          className={`min-w-0 flex-1 truncate text-sm ${selected ? "font-medium text-[#172033]" : "text-[#7b8493]"}`}
        >
          {selected ? `@${selected.username}` : "Sélectionnez votre compte"}
        </span>
        <ChevronDown
          size={17}
          className={`shrink-0 text-[#687386] transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open && (
        <div
          role="listbox"
          className="absolute left-0 right-0 top-[calc(100%+6px)] z-30 overflow-hidden rounded-[4px] border border-[#cfd5dd] bg-white p-1 shadow-[0_12px_30px_rgba(23,32,51,0.16)]"
        >
          {accounts.length ? (
            accounts.map((account) => (
              <button
                key={account.id}
                type="button"
                role="option"
                aria-selected={account.id === value}
                onClick={() => {
                  onChange(account.id);
                  setOpen(false);
                }}
                className={`flex w-full items-center gap-3 rounded-[3px] px-3 py-2.5 text-left text-sm ${account.id === value ? "bg-[#eef5fa] font-semibold text-[#172033]" : "hover:bg-[#f5f7f9]"}`}
              >
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[#f7e9f0] text-[#c52b72]">
                  <Camera size={14} />
                </span>
                <span className="min-w-0 flex-1 truncate">
                  @{account.username}
                </span>
                {account.id === value && (
                  <Check size={16} className="text-[#178153]" />
                )}
              </button>
            ))
          ) : (
            <div className="px-3 py-4 text-center text-sm text-[#687386]">
              Aucun compte configuré
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function DateField({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: string;
  min?: string;
  max?: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="block min-w-0">
      <span className="mb-2 block text-xs font-semibold uppercase text-[#687386]">
        {label}
      </span>
      <span className="relative block min-w-0">
        <CalendarDays
          className="pointer-events-none absolute left-3 top-1/2 z-10 -translate-y-1/2 text-[#687386]"
          size={18}
        />
        <input
          className="block h-11 w-full min-w-0 max-w-full appearance-none rounded-none border border-[#cfd5dd] bg-white py-0 pl-10 pr-3 text-left text-sm leading-[42px] outline-none focus:border-[#238bd0] [&::-webkit-date-and-time-value]:m-0 [&::-webkit-date-and-time-value]:text-left [&::-webkit-date-and-time-value]:leading-[42px]"
          type="date"
          value={value}
          min={min}
          max={max}
          onChange={(e) => onChange(e.target.value)}
          required
        />
      </span>
    </label>
  );
}
function Status({ children }: { children: React.ReactNode }) {
  return (
    <div className="mt-8 grid min-h-[390px] place-items-center border border-dashed border-[#cfd5dd] bg-white px-6 text-center text-sm text-[#687386]">
      <div>{children}</div>
    </div>
  );
}
