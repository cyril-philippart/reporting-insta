"use client";
/* eslint-disable @next/next/no-img-element -- Meta returns short-lived CDN URLs that cannot use stable Next image hosts. */

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Bookmark, CircleCheck, Eye, Heart, ImageOff, Mail, MessageCircle, Play, RefreshCw, Send, TriangleAlert, X, type LucideIcon } from "lucide-react";
import { AccountAvatar } from "./account-avatar";
import { apiFetch } from "./api-fetch";
import { useShell, type ManagedAccount } from "./app-shell";
import { AlertCard, ago, type Alert } from "./alert-card";
import { PageLoader, WithAccount } from "./account-page";
import { SECTIONS } from "./today";
import { UpcomingPosts } from "./upcoming-posts";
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

/** One client at a glance: what to post this week, figures from the last check, its alerts and its latest posts. */
function Overview({ account }: { account: ManagedAccount }) {
  const { role, setAlertSummary } = useShell();
  // The editorial calendar and Publication are the agency's, not part of the reviewers' access.
  const agency = role === "admin";
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [now, setNow] = useState<number | null>(null);
  const unreadComments = useUnreadComments(account.id);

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


  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <AccountAvatar accountId={account.id} className="size-14" iconSize={24} />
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
                // The refresh sits with the date it changes, not as a big button.
                <span className="flex items-center gap-1">
                  {data.scanning ? "Actualisation en cours…" : data.checkedAt ? `Actualisé ${ago(data.checkedAt, now)}` : "Jamais actualisé"}
                  <button
                    type="button"
                    onClick={() => void post({ action: "scan" })}
                    disabled={data.scanning}
                    aria-label="Actualiser tous les comptes maintenant"
                    title="Actualiser tous les comptes maintenant"
                    className="-my-1 grid size-7 place-items-center rounded-full text-[#238bd0] hover:bg-[#e8f1fb] disabled:text-[#9aa3b2] disabled:hover:bg-transparent"
                  >
                    <RefreshCw size={14} className={data.scanning ? "animate-spin" : ""} />
                  </button>
                </span>
              )}
            </p>
          </div>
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
          {unreadComments ? <NewComments accountId={account.id} count={unreadComments} /> : null}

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

          {data.snapshot ? (
            <KeyFigures snapshot={data.snapshot} now={now} />
          ) : (
            <div className="border border-dashed border-[#cfd5dd] bg-white px-6 py-8 text-center text-sm text-[#687386]">
              <b className="text-[#384456]">Pas encore de données pour ce compte</b>
              <p className="mt-1">
                {data.scanning
                  ? "L’actualisation est en cours, les chiffres apparaîtront dans un instant."
                  : "Les chiffres apparaissent après la prochaine actualisation automatique, ou cliquez sur la flèche ↻ à côté de la date d’actualisation."}
              </p>
            </div>
          )}

          {agency && <UpcomingPosts accountId={account.id} />}

          {data.snapshot && data.snapshot.posts.length > 0 && <RecentPosts posts={data.snapshot.posts.slice(0, 12)} />}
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
      hint: "Au total",
    },
    ...(month
      ? [
          {
            label: "Followers gagnés",
            value: month.follows.current === null ? "—" : `+${number.format(month.follows.current)}`,
            delta: change(month.follows),
            hint: versus,
          },
        ]
      : []),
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
      <div className={`grid grid-cols-2 gap-3 ${tiles.length === 6 ? "md:grid-cols-3 xl:grid-cols-6" : "lg:grid-cols-4"}`}>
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

const postFullDate = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Paris" });

/** Instagram's own font stack and number style: "3 866", then "12,4 k" from 10 000. */
const INSTAGRAM_FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
const instagramNumber = (value: number) => (value < 10_000 ? number.format(value) : compact.format(value));

function PostFigure({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: number | null | undefined }) {
  return (
    <span className="flex items-center gap-0.5 whitespace-nowrap sm:gap-1" title={label}>
      <Icon className="size-4 shrink-0 sm:size-5" strokeWidth={1.8} aria-hidden />
      <span className="sr-only">{label} : </span>
      {value === null || value === undefined ? "—" : instagramNumber(value)}
    </span>
  );
}

function RecentPosts({ posts }: { posts: TopContent[] }) {
  return (
    <section>
      <h2 className="mb-3 text-lg font-bold">Publications récentes</h2>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 2xl:grid-cols-6">
        {posts.map((post) => {
          const ViewsIcon = post.type === "Reel" ? Play : Eye;
          return (
            <li key={post.id}>
              <a href={post.permalink} target="_blank" rel="noreferrer" className="group block border border-[#dfe3e8] bg-white hover:border-[#bfc7d1]">
                {/* Views on the picture, like Instagram's profile grid. */}
                <div className="relative">
                  <PostImage src={post.imageUrl} />
                  <span
                    title="Vues"
                    className="absolute bottom-2 left-2 flex items-center gap-1 text-sm font-semibold text-white [text-shadow:0_1px_3px_rgba(0,0,0,.6)]"
                    style={{ fontFamily: INSTAGRAM_FONT }}
                  >
                    <ViewsIcon size={16} strokeWidth={2} className="drop-shadow-[0_1px_2px_rgba(0,0,0,.6)]" aria-hidden />
                    <span className="sr-only">Vues : </span>
                    {post.views === null ? "—" : instagramNumber(post.views)}
                  </span>
                </div>
                <div className="px-2.5 py-2.5 sm:px-3">
                  <p className="flex flex-wrap items-center justify-between gap-x-2 text-[11px] font-semibold uppercase tracking-wide text-[#7a8494]">
                    <span>{post.type}</span>
                    <time dateTime={post.publishedAt} className="whitespace-nowrap normal-case tracking-normal">
                      {postFullDate.format(new Date(post.publishedAt))}
                    </time>
                  </p>
                  {/* Instagram's action bar: likes, comments, shares on the left, saves on the right. */}
                  <p className="mt-2 flex items-center gap-2 text-[13px] font-semibold sm:gap-4 sm:text-sm text-[#0c1014]" style={{ fontFamily: INSTAGRAM_FONT }}>
                    <PostFigure icon={Heart} label="J’aime" value={post.likes} />
                    <PostFigure icon={MessageCircle} label="Commentaires" value={post.comments} />
                    <PostFigure icon={Send} label="Partages" value={post.shares} />
                    <span className="ml-auto">
                      <PostFigure icon={Bookmark} label="Enregistrements" value={post.saves} />
                    </span>
                  </p>
                </div>
              </a>
            </li>
          );
        })}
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

/** New comments since the last visit; null while unknown or when they cannot be read. */
function useUnreadComments(accountId: string) {
  const [unread, setUnread] = useState<number | null>(null);
  useEffect(() => {
    let cancelled = false;
    apiFetch(`/api/comments?accountId=${encodeURIComponent(accountId)}&summary=1`)
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: { unread?: number } | null) => {
        if (!cancelled && typeof payload?.unread === "number") setUnread(payload.unread);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [accountId]);
  return unread;
}

/** "3 nouveaux commentaires", linking to the inbox. */
function NewComments({ accountId, count }: { accountId: string; count: number }) {
  return (
    <Link
      href={`/comptes/${encodeURIComponent(accountId)}/commentaires`}
      className="flex items-center gap-3 border border-[#f5c9d8] bg-[#fdf3f7] px-4 py-3 text-sm text-[#7d1f43] hover:border-[#e9a3bd]"
    >
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#d6336c] text-white">
        <MessageCircle size={17} />
      </span>
      <span className="flex-1">
        <b>
          {count} nouveau{count > 1 ? "x" : ""} commentaire{count > 1 ? "s" : ""}
        </b>{" "}
        depuis votre dernière visite
      </span>
      <span className="inline-flex items-center gap-1 font-semibold">
        Répondre <ArrowRight size={15} />
      </span>
    </Link>
  );
}
