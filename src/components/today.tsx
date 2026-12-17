"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, CircleCheck, LoaderCircle, RefreshCw, Send, TriangleAlert, X } from "lucide-react";
import { apiFetch } from "./api-fetch";
import { useShell } from "./app-shell";
import { AlertCard, TONE_STYLE, ago, type Alert, type Tone } from "./alert-card";
import { formatPeriodLabel } from "@/lib/reporting/dates";

type AlertsView = { alerts: Alert[]; lastScanAt: string | null; scanning: boolean };

type CampaignSummary = {
  month: string;
  period: { start: string; end: string };
  items: Array<{ status: string }>;
  missing: unknown[];
};

export const SECTIONS: Array<{ tone: Tone; title: string }> = [
  { tone: "critical", title: "À régler" },
  { tone: "warning", title: "À surveiller" },
  { tone: "positive", title: "Bonnes nouvelles" },
];

const todayFormat = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Paris" });

/** Home page: what needs attention today across every client. */
export function Today() {
  const { accounts, ready, role, setAlertSummary } = useShell();
  const [view, setView] = useState<AlertsView | null>(null);
  const [error, setError] = useState("");
  // Set in the browser only: the page is prerendered without a clock.
  const [now, setNow] = useState<number | null>(null);
  const [reports, setReports] = useState<{ label: string; pending: number } | null>(null);

  const apply = useCallback(
    (data: AlertsView) => {
      setView(data);
      setAlertSummary(data.alerts);
    },
    [setAlertSummary],
  );

  const load = useCallback(
    async (init?: RequestInit) => {
      try {
        const response = await apiFetch("/api/alerts", init);
        const data = await response.json();
        if (!response.ok) throw new Error(data.error ?? "Chargement impossible.");
        setError("");
        apply(data);
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "Chargement impossible.");
      }
    },
    [apply],
  );

  useEffect(() => {
    if (!ready) return;
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load, ready]);

  // While a check runs, follow it; otherwise keep the "checked … ago" label fresh.
  useEffect(() => {
    const timer = window.setTimeout(
      () => {
        setNow(Date.now());
        if (view?.scanning) void load();
      },
      now === null ? 0 : view?.scanning ? 3000 : 60_000,
    );
    return () => window.clearTimeout(timer);
  }, [view, now, load]);

  // Monthly reports waiting to be sent.
  useEffect(() => {
    if (!ready || role !== "admin") return;
    apiFetch("/api/campaigns")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: CampaignSummary | null) => {
        if (!data) return;
        const pending = data.items.filter((item) => item.status !== "sent").length;
        const prepared = data.items.length > 0;
        if (prepared && pending > 0)
          setReports({ label: formatPeriodLabel(data.period.start, data.period.end), pending });
      })
      .catch(() => {
        /* The card is informative only. */
      });
  }, [ready, role]);

  function scan() {
    void load({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "scan" }) });
  }

  function dismiss(keys: string[]) {
    if (view) apply({ ...view, alerts: view.alerts.filter((alert) => !keys.includes(alert.key)) });
    void load({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "dismiss", keys }) });
  }

  function dismissSection(title: string, items: Alert[]) {
    if (items.length > 1 && !confirm(`Masquer les ${items.length} alertes « ${title} » ?`)) return;
    dismiss(items.map((alert) => alert.key));
  }

  const alerts = view?.alerts ?? [];
  const watched = accounts.length;
  const formatted = now === null ? "" : todayFormat.format(new Date(now));
  const date = formatted.charAt(0).toUpperCase() + formatted.slice(1);

  return (
    <div className="mx-auto max-w-[1100px]">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          {/* The date is known only in the browser: the line keeps its height until then. */}
          <h1 className="min-h-8 text-2xl font-bold sm:min-h-9 sm:text-3xl">{date}</h1>
          <p className="mt-2 min-h-5 text-sm text-[#687386]">
            {now === null ? null : view?.scanning ? (
              <>Actualisation en cours…</>
            ) : view?.lastScanAt ? (
              <>Actualisé {ago(view.lastScanAt, now)}</>
            ) : null}
          </p>
        </div>
        <div className="flex w-full gap-2 sm:w-auto">
          <button
            type="button"
            onClick={scan}
            disabled={!view || view.scanning || !accounts.length}
            className="flex h-10 shrink-0 items-center justify-center gap-2 border border-[#bfc7d1] bg-white px-4 text-sm font-semibold hover:bg-[#f5f7f9] disabled:opacity-60"
          >
            <RefreshCw size={16} className={view?.scanning ? "animate-spin" : ""} />
            <span className="hidden sm:inline">Actualiser</span>
            <span className="sm:hidden">Actualiser</span>
          </button>
        </div>
      </div>

      {reports && (
        <Link
          href="/envois"
          className="mb-6 flex items-center gap-4 border border-[#dfe3e8] border-l-[3px] border-l-[#238bd0] bg-white p-4 hover:bg-[#fafbfc]"
        >
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#eef5fa] text-[#238bd0]">
            <Send size={18} />
          </span>
          <span className="min-w-0 flex-1">
            <b className="block text-sm">
              Rapports de {reports.label.toLowerCase()} : {reports.pending} à envoyer
            </b>
            <span className="text-sm text-[#687386]">Relisez-les puis envoyez-les à vos clients.</span>
          </span>
          <ArrowRight size={18} className="shrink-0 text-[#687386]" />
        </Link>
      )}

      {error && (
        <div role="alert" className="mb-6 flex gap-3 border border-[#efc6c8] bg-[#fff7f7] px-4 py-3 text-sm text-[#a82c35]">
          <TriangleAlert size={18} className="shrink-0" />
          {error}
        </div>
      )}

      {!view || !ready || now === null ? (
        <Placeholder>
          <LoaderCircle className="mx-auto animate-spin text-[#238bd0]" />
        </Placeholder>
      ) : !accounts.length ? (
        <Placeholder>
          <b>Aucun compte Instagram</b>
          <p className="mt-1">
            Ajoutez vos clients depuis la page{" "}
            <Link href="/parametres" className="font-semibold text-[#238bd0] underline">
              Paramètres comptes
            </Link>
            .
          </p>
        </Placeholder>
      ) : alerts.length === 0 ? (
        <Placeholder>
          {view.lastScanAt || !view.scanning ? (
            <>
              <div className="mx-auto mb-4 grid size-12 place-items-center rounded-full bg-[#e6f5ec] text-[#1f7a4a]">
                <CircleCheck size={24} />
              </div>
              <b>Rien à signaler</b>
              <p className="mt-1">
                {view.lastScanAt
                  ? `Aucune alerte sur ${watched > 1 ? `vos ${watched} comptes` : "ce compte"}. Les comptes sont actualisés automatiquement toutes les 6 heures.`
                  : "Les comptes n’ont pas encore été actualisés. Lancez une première actualisation."}
              </p>
            </>
          ) : (
            <>
              <LoaderCircle className="mx-auto mb-3 animate-spin text-[#238bd0]" />
              <b>Première actualisation en cours…</b>
              <p className="mt-1">Les statistiques de chaque compte sont analysées, cela peut prendre une minute.</p>
            </>
          )}
        </Placeholder>
      ) : (
        <div className="flex flex-col gap-8">
          {SECTIONS.map((section) => {
            const items = alerts.filter((alert) => alert.tone === section.tone);
            if (!items.length) return null;
            return (
              <section key={section.tone}>
                <div className="mb-3 flex items-center justify-between gap-3">
                  <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-[#536074]">
                    <span className="size-2 rounded-full" style={{ background: TONE_STYLE[section.tone].dot }} />
                    {section.title}
                    <span className="font-semibold text-[#8a93a3]">{items.length}</span>
                  </h2>
                  <button
                    type="button"
                    onClick={() => dismissSection(section.title, items)}
                    className="flex h-8 items-center gap-1.5 px-2 text-xs font-semibold text-[#d4553c] hover:bg-[#fdf1ee] hover:text-[#b42318]"
                  >
                    <X size={14} />
                    Tout masquer
                  </button>
                </div>
                <ul className="flex flex-col gap-3">
                  {items.map((alert) => (
                    <AlertCard key={alert.key} alert={alert} now={now} onDismiss={() => dismiss([alert.key])} />
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Placeholder({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-[320px] place-items-center border border-dashed border-[#cfd5dd] bg-white px-6 text-center text-sm text-[#687386]">
      <div>{children}</div>
    </div>
  );
}
