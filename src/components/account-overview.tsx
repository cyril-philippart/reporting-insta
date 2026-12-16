"use client";
/* eslint-disable @next/next/no-img-element -- Meta returns short-lived CDN URLs that cannot use stable Next image hosts. */

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Camera, CircleCheck, Eye, Heart, ImageOff, Mail, RefreshCw, TriangleAlert, X } from "lucide-react";
import { apiFetch } from "./api-fetch";
import { useShell, type ManagedAccount } from "./app-shell";
import { AlertCard, ago, type Alert } from "./alert-card";
import { PageLoader, WithAccount } from "./account-page";
import { SECTIONS } from "./today";
import type { TopContent } from "@/lib/reporting/types";
import type { AccountSnapshot } from "@/lib/alerts/store";

type Overview = {
  snapshot: AccountSnapshot | null;
  checkedAt: string | null;
  alerts: Alert[];
  scanning: boolean;
};

const number = new Intl.NumberFormat("fr-FR");
const compact = new Intl.NumberFormat("fr-FR", { notation: "compact", maximumFractionDigits: 1 });
const postDate = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "Europe/Paris" });

const dayMonth = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" });

/** "1er – 16 déc." from two YYYY-MM-DD days of the same month. */
function shortRange(start: string, end: string) {
  const first = new Date(`${start}T00:00:00Z`);
  const last = new Date(`${end}T00:00:00Z`);
  const day = (date: Date) => (date.getUTCDate() === 1 ? "1er" : String(date.getUTCDate()));
  return start === end ? `${day(first)} ${dayMonth.format(first).split(" ").slice(1).join(" ")}` : `${day(first)} – ${day(last)} ${dayMonth.format(last).split(" ").slice(1).join(" ")}`;
}

function change(metric: { current: number | null; previous: number | null }) {
  if (metric.current === null || metric.previous === null || metric.previous === 0) return null;
  return Math.round(((metric.current - metric.previous) / metric.previous) * 100);
}

export function AccountOverview() {
  return <WithAccount>{(account) => <Overview key={account.id} account={account} />}</WithAccount>;
}

/** One client at a glance: figures from the last check, its alerts and its latest posts. */
function Overview({ account }: { account: ManagedAccount }) {
  const { setAlertSummary } = useShell();
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [now, setNow] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await apiFetch(`/api/overview?accountId=${encodeURIComponent(account.id)}`);
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Chargement impossible.");
      setError("");
      setData(payload);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Chargement impossible.");
    }
  }, [account.id]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  // Clock set in the browser; while a check runs, follow it.
  useEffect(() => {
    const timer = window.setTimeout(
      () => {
        setNow(Date.now());
        if (data?.scanning) void load();
      },
      now === null ? 0 : data?.scanning ? 3000 : 60_000,
    );
    return () => window.clearTimeout(timer);
  }, [data, now, load]);

  async function post(body: object) {
    const response = await apiFetch("/api/alerts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (response.ok) setAlertSummary((await response.json()).alerts);
    await load();
  }

  function dismiss(keys: string[]) {
    if (data) setData({ ...data, alerts: data.alerts.filter((alert) => !keys.includes(alert.key)) });
    void post({ action: "dismiss", keys });
  }

  function dismissAll(alerts: Alert[]) {
    if (alerts.length > 1 && !confirm(`Masquer les ${alerts.length} alertes de @${account.username} ?`)) return;
    dismiss(alerts.map((alert) => alert.key));
  }

  const base = `/comptes/${encodeURIComponent(account.id)}`;

  return (
    <div className="mx-auto max-w-[1100px]">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <span className="grid size-14 shrink-0 place-items-center rounded-full bg-[#f7e9f0] text-[#c52b72]">
            <Camera size={24} />
          </span>
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-bold sm:text-3xl">@{account.username}</h1>
            <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[#687386]">
              {account.clientEmail && (
                <span className="flex min-w-0 items-center gap-1.5">
                  <Mail size={14} className="shrink-0" />
                  <span className="truncate">{account.clientEmail}</span>
                </span>
              )}
              {now !== null && data && (
                <span>{data.scanning ? "Actualisation en cours…" : data.checkedAt ? `Actualisé ${ago(data.checkedAt, now)}` : "Jamais actualisé"}</span>
              )}
            </p>
          </div>
        </div>
        <div className="flex w-full gap-2 sm:w-auto">
          <button
            type="button"
            onClick={() => void post({ action: "scan" })}
            disabled={!data || data.scanning}
            title="Actualiser tous les comptes maintenant"
            className="flex h-10 items-center justify-center gap-2 border border-[#bfc7d1] bg-white px-4 text-sm font-semibold hover:bg-[#f5f7f9] disabled:opacity-60"
          >
            <RefreshCw size={16} className={data?.scanning ? "animate-spin" : ""} />
            Actualiser
          </button>
          <Link
            href={`${base}/statistiques`}
            className="flex h-10 flex-1 items-center justify-center gap-2 bg-[#172033] px-4 text-sm font-semibold text-white hover:bg-[#273550] sm:flex-none"
          >
            Statistiques détaillées
            <ArrowRight size={16} />
          </Link>
        </div>
      </div>

      {error && (
        <div role="alert" className="mb-6 flex gap-3 border border-[#efc6c8] bg-[#fff7f7] px-4 py-3 text-sm text-[#a82c35]">
          <TriangleAlert size={18} className="shrink-0" />
          {error}
        </div>
      )}

      {!data || now === null ? (
        error ? null : <PageLoader />
      ) : (
        <div className="flex flex-col gap-8">
          {data.snapshot ? (
            <KeyFigures snapshot={data.snapshot} now={now} />
          ) : (
            <div className="border border-dashed border-[#cfd5dd] bg-white px-6 py-8 text-center text-sm text-[#687386]">
              <b className="text-[#384456]">Pas encore de données pour ce compte</b>
              <p className="mt-1">
                {data.scanning
                  ? "L’actualisation est en cours, les chiffres apparaîtront dans un instant."
                  : "Les chiffres apparaissent après la prochaine actualisation automatique, ou cliquez sur « Actualiser »."}
              </p>
            </div>
          )}

          <section>
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="text-lg font-bold">Alertes</h2>
              {data.alerts.length > 0 && (
                <button
                  type="button"
                  onClick={() => dismissAll(data.alerts)}
                  className="flex h-8 items-center gap-1.5 px-2 text-xs font-semibold text-[#d4553c] hover:bg-[#fdf1ee] hover:text-[#b42318]"
                >
                  <X size={14} />
                  Tout masquer
                </button>
              )}
            </div>
            {data.alerts.length === 0 ? (
              <div className="flex items-center gap-3 border border-[#dfe3e8] bg-white px-4 py-4 text-sm text-[#5b6472]">
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#e6f5ec] text-[#1f7a4a]">
                  <CircleCheck size={18} />
                </span>
                Rien à signaler sur ce compte.
              </div>
            ) : (
              <ul className="flex flex-col gap-3">
                {SECTIONS.flatMap((section) => data.alerts.filter((alert) => alert.tone === section.tone)).map((alert) => (
                  <AlertCard key={alert.key} alert={alert} now={now} showAccount={false} onDismiss={() => dismiss([alert.key])} />
                ))}
              </ul>
            )}
          </section>

          {data.snapshot && data.snapshot.posts.length > 0 && <RecentPosts posts={data.snapshot.posts.slice(0, 8)} now={now} />}
        </div>
      )}
    </div>
  );
}

function KeyFigures({ snapshot, now }: { snapshot: NonNullable<Overview["snapshot"]>; now: number }) {
  const latest = [...snapshot.posts].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))[0];
  // Calendar days in Paris: a post from yesterday evening is "Hier", even less than 24 hours ago.
  const parisDay = (time: number) => Date.parse(new Date(time).toLocaleDateString("en-CA", { timeZone: "Europe/Paris" }));
  const daysSince = latest ? Math.round((parisDay(now) - parisDay(Date.parse(latest.publishedAt))) / 86_400_000) : null;
  const value = (metric: number | null) => (metric === null ? "—" : number.format(metric));
  const { month } = snapshot;
  const gained = month?.follows.current;
  // Month to date; snapshots taken before it existed still show the last 7 days.
  const figures = month
    ? [
        { label: "Vues", metric: month.views },
        { label: "Couverture", metric: month.reach },
        { label: "Interactions", metric: month.interactions },
      ]
    : [
        { label: "Vues · 7 jours", metric: snapshot.views },
        { label: "Couverture · 7 jours", metric: snapshot.reach },
      ];
  const versus = month ? `vs ${shortRange(month.previousStart, month.previousEnd)}` : "vs 7 jours précédents";
  const tiles = [
    {
      label: "Followers",
      value: value(snapshot.followersCount),
      delta: null,
      hint: typeof gained === "number" ? `+${number.format(gained)} ce mois-ci` : "Au total",
    },
    ...figures.map(({ label, metric }) => ({ label, value: value(metric.current), delta: change(metric), hint: versus })),
    {
      label: "Dernier post",
      value: daysSince === null ? "—" : daysSince === 0 ? "Aujourd’hui" : daysSince === 1 ? "Hier" : `Il y a ${daysSince} j`,
      delta: null,
      hint: latest ? postDate.format(new Date(latest.publishedAt)) : "Aucune publication",
    },
  ];
  return (
    <section>
      {month && (
        <p className="mb-2 text-sm text-[#687386]">
          Depuis le début du mois · {shortRange(month.start, month.end)}
        </p>
      )}
      <div className={`grid grid-cols-2 gap-3 ${tiles.length === 5 ? "lg:grid-cols-5 [&>*:last-child]:col-span-2 lg:[&>*:last-child]:col-span-1" : "lg:grid-cols-4"}`}>
      {tiles.map((tile) => (
        <div key={tile.label} className="border border-[#dfe3e8] bg-white px-4 py-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#687386]">{tile.label}</p>
          <p className="mt-2 text-2xl font-bold">{tile.value}</p>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-[#7a8494]">
            {tile.delta !== null && (
              <span className={`font-bold ${tile.delta >= 0 ? "text-[#1f7a4a]" : "text-[#b3412b]"}`}>
                {tile.delta >= 0 ? "+" : "−"}
                {Math.abs(tile.delta)} %
              </span>
            )}
            {tile.hint}
          </p>
        </div>
      ))}
      </div>
    </section>
  );
}

function RecentPosts({ posts, now }: { posts: TopContent[]; now: number }) {
  return (
    <section>
      <h2 className="mb-3 text-lg font-bold">Publications récentes</h2>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {posts.map((post) => (
          <li key={post.id}>
            <a href={post.permalink} target="_blank" rel="noreferrer" className="group block border border-[#dfe3e8] bg-white hover:border-[#bfc7d1]">
              <PostImage src={post.imageUrl} />
              <div className="px-3 py-2.5">
                <p className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wide text-[#7a8494]">
                  <span>{post.type}</span>
                  <span className="normal-case tracking-normal">{ago(post.publishedAt, now)}</span>
                </p>
                <p className="mt-1.5 flex items-center gap-3 text-sm font-semibold">
                  <span className="flex items-center gap-1" title="Vues">
                    <Eye size={14} className="text-[#7a8494]" />
                    {post.views === null ? "—" : compact.format(post.views)}
                  </span>
                  <span className="flex items-center gap-1" title="Interactions">
                    <Heart size={14} className="text-[#7a8494]" />
                    {post.interactions === null ? "—" : compact.format(post.interactions)}
                  </span>
                </p>
              </div>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

function PostImage({ src }: { src: string | null }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed)
    return (
      <div className="grid aspect-square place-items-center bg-[#eef1f5] text-[#a3abb8]">
        <ImageOff size={22} />
      </div>
    );
  return <img src={src} alt="" onError={() => setFailed(true)} className="aspect-square w-full bg-[#eef1f5] object-cover" />;
}
