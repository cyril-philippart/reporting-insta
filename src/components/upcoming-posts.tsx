"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Sparkles,
} from "lucide-react";
import { apiFetch } from "./api-fetch";
import { FORMAT_COLORS, FORMAT_ICONS } from "./format-style";
import { PendingPlanCard, usePendingPlan } from "./pending-plan";
import { addDays, dayKey, toInputs } from "@/lib/calendar/dates";
import { STATUS_LABELS } from "@/lib/calendar/rules";
import type { PlannedPost, PostFormat, PostStatus } from "@/lib/calendar/types";

const DAYS = 7;

function startOfToday() {
  const day = new Date();
  day.setHours(0, 0, 0, 0);
  return day;
}
/** How far to look for the next thing to post when the coming week is empty. */
const AHEAD = 60;
const weekday = new Intl.DateTimeFormat("fr-FR", { weekday: "short" });
const shortDay = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "short",
});
const longDay = new Intl.DateTimeFormat("fr-FR", {
  weekday: "long",
  day: "numeric",
  month: "long",
});

/** One post of the calendar. */
type Item = {
  key: string;
  date: string;
  time: string;
  format: PostFormat;
  title: string;
  status: PostStatus;
  href: string;
};

const STATUS_TONES: Record<PostStatus, string> = {
  draft: "bg-[#eef1f5] text-[#536074]",
  pending: "bg-[#fff4de] text-[#8a5a00]",
  changes: "bg-[#fdecea] text-[#a82c35]",
  approved: "bg-[#e6f5ec] text-[#1f7a4a]",
  published: "bg-[#e3effa] text-[#1d5f9a]",
};

/** A post's subject: the idea's title kept in its notes, else the caption's first line. */
function titleOf(post: PlannedPost) {
  const line = (text: string) =>
    text
      .split("\n")
      .map((part) => part.trim())
      .find(Boolean) ?? "";
  return (line(post.notes) || line(post.caption) || post.format).slice(0, 90);
}

/**
 * What to post and when, a week at a time: by default the next 7 days (or the first later week with
 * something planned), then any week with the arrows.
 * Only the calendar's posts, with their status: the editorial plan's ideas show once validated
 * (added to the calendar); until then, a notice says so.
 */
export function UpcomingPosts({ accountId }: { accountId: string }) {
  /** The first day shown, once chosen with the arrows; null: the coming week, or the next with content. */
  const [week, setWeek] = useState<Date | null>(null);
  const [view, setView] = useState<{
    days: Date[];
    items: Item[];
    later: boolean;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const base = `/comptes/${encodeURIComponent(accountId)}`;
  const pending = usePendingPlan(accountId);

  useEffect(() => {
    let live = true;
    const today = startOfToday();
    const from = week ?? today;
    const span = week ? DAYS : AHEAD;
    const range = new Set(
      Array.from({ length: span }, (_, index) => dayKey(addDays(from, index))),
    );
    const query = new URLSearchParams({
      from: from.toISOString(),
      to: addDays(from, span).toISOString(),
      accountId,
    });
    const timer = window.setTimeout(() => setLoading(true), 0);
    apiFetch(`/api/calendar?${query}`)
      .then((response) => (response.ok ? response.json() : []))
      .catch(() => [])
      .then((planned: PlannedPost[]) => {
        if (!live) return;
        const posts: Item[] = (Array.isArray(planned) ? planned : []).map(
          (post) => {
            const at = toInputs(post.scheduledAt);
            return {
              key: post.id,
              date: at.date,
              time: at.time,
              format: post.format,
              title: titleOf(post),
              status: post.status,
              href: `${base}/publication?mois=${at.date.slice(0, 7)}`,
            };
          },
        );
        const all = posts
          .filter((item) => range.has(item.date))
          .sort((a, b) =>
            `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`),
          );
        // Chosen week; else the coming one, or, when it is empty, the first week with something to post.
        const thisWeek = new Set(
          Array.from({ length: DAYS }, (_, index) =>
            dayKey(addDays(today, index)),
          ),
        );
        const first =
          week ??
          (all.some((item) => thisWeek.has(item.date)) || !all.length
            ? today
            : new Date(`${all[0].date}T00:00:00`));
        const days = Array.from({ length: DAYS }, (_, index) =>
          addDays(first, index),
        );
        const keys = new Set(days.map(dayKey));
        setView({
          days,
          items: all.filter((item) => keys.has(item.date)),
          later: !week && first !== today,
        });
        setLoading(false);
      });
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [accountId, base, week]);

  const items = view?.items ?? null;
  const days = view?.days ?? [];
  const later = view?.later ?? false;
  const move = (weeks: number) =>
    days.length && setWeek(addDays(days[0], weeks * DAYS));
  const onThisWeek =
    days.length > 0 && dayKey(days[0]) === dayKey(startOfToday());
  const span = days.length
    ? `${shortDay.format(days[0])} – ${shortDay.format(days[days.length - 1])}`
    : "";
  const today = dayKey(new Date());
  const next = items?.find(
    (item) => item.status !== "published" && item.date >= today,
  );

  return (
    <section>
      <div className="mb-3">
        <div>
          <h2 className="text-lg font-bold">À poster</h2>
          <p className="text-sm text-[#687386]">
            {week
              ? "Les posts prévus au calendrier et leur statut."
              : later && days.length
                ? `Rien cette semaine. Ensuite, à partir du ${longDay.format(days[0])} : les posts prévus au calendrier et leur statut.`
                : "Les 7 prochains jours : les posts prévus au calendrier et leur statut."}
          </p>
        </div>
      </div>

      {items === null ? (
        <div className="h-40 animate-pulse border border-[#dfe3e8] bg-white" />
      ) : items.length === 0 && !week && !pending ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border border-dashed border-[#cfd5dd] bg-white px-5 py-5 text-sm text-[#536074]">
          <span>
            <b className="text-[#172033]">
              Rien de prévu pour les deux prochains mois.
            </b>{" "}
            Préparez le mois avec le planning proposé par l’IA.
          </span>
          <Link
            href={`${base}/editorial`}
            className="inline-flex h-10 items-center gap-2 bg-[#172033] px-4 font-semibold text-white hover:bg-[#273550]"
          >
            <Sparkles size={16} />
            Préparer le planning
          </Link>
        </div>
      ) : (
        <div
          className={`border border-[#dfe3e8] bg-white transition-opacity ${loading ? "opacity-60" : ""}`}
        >
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-[#e5e9ef] bg-[#f9fafb] px-4 py-2">
            {next ? (
              <Link
                href={next.href}
                className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 py-1 text-sm hover:opacity-80"
              >
                <span className="font-bold uppercase tracking-wide text-[#7a8494]">
                  Prochain
                </span>
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#172033] first-letter:uppercase">
                  <CalendarDays size={15} aria-hidden />
                  {next.date === today
                    ? "Aujourd’hui"
                    : longDay.format(new Date(`${next.date}T12:00:00`))}
                </span>
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#172033]">
                  <Clock size={15} aria-hidden />
                  {next.time.replace(":", " h ")}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${FORMAT_COLORS[next.format].badge}`}
                >
                  {next.format}
                </span>
                <span className="min-w-0 truncate text-[#384456]">
                  {next.title}
                </span>
              </Link>
            ) : (
              <span className="py-1 text-sm text-[#7a8494]">
                Rien à publier cette semaine.
              </span>
            )}
            <div className="ml-auto flex items-center gap-3">
              {!onThisWeek && (
                <button
                  type="button"
                  onClick={() => setWeek(startOfToday())}
                  className="text-sm font-semibold text-[#238bd0] hover:underline"
                >
                  Cette semaine
                </button>
              )}
              <div className="flex items-center border border-[#dfe3e8] bg-white text-[#172033]">
                <button
                  type="button"
                  onClick={() => move(-1)}
                  aria-label="Semaine précédente"
                  className="grid size-8 place-items-center hover:bg-[#f3f5f8]"
                >
                  <ChevronLeft size={16} />
                </button>
                <span
                  className={`min-w-[124px] border-x border-[#dfe3e8] px-3 text-center text-[13px] font-semibold leading-8 ${loading ? "text-[#a4acb9]" : ""}`}
                >
                  {span}
                </span>
                <button
                  type="button"
                  onClick={() => move(1)}
                  aria-label="Semaine suivante"
                  className="grid size-8 place-items-center hover:bg-[#f3f5f8]"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>
          </div>
          <div className="relative">
            {pending && items.length === 0 && (
              <PendingPlanCard accountId={accountId} pending={pending} />
            )}
            <ol
              className="grid divide-y divide-[#e5e9ef] lg:grid-cols-7 lg:divide-x lg:divide-y-0"
              // Room for the card laid over an empty week.
              style={pending && items.length === 0 ? { minHeight: 190 } : undefined}
            >
              {days.map((day) => {
                const key = dayKey(day);
                const ofDay = items.filter((item) => item.date === key);
                return (
                  <li
                    key={key}
                    className={`min-w-0 p-2.5 lg:min-h-[150px] ${ofDay.length ? "" : "hidden lg:block"}`}
                  >
                    <p
                      className={`mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase ${key === today ? "text-[#238bd0]" : "text-[#687386]"}`}
                    >
                      {key === today
                        ? "Aujourd’hui"
                        : weekday.format(day).replace(".", "")}
                      <span
                        className={`grid size-6 place-items-center rounded-full text-xs ${key === today ? "bg-[#238bd0] text-white" : "text-[#172033]"}`}
                      >
                        {day.getDate()}
                      </span>
                    </p>
                    <div className="grid gap-1.5">
                      {ofDay.map((item) => {
                        const Icon = FORMAT_ICONS[item.format];
                        return (
                          <Link
                            key={item.key}
                            href={item.href}
                            title={`${item.format} · ${STATUS_LABELS[item.status]}`}
                            className={`block border-l-[3px] p-1.5 hover:brightness-95 ${FORMAT_COLORS[item.format].chip}`}
                          >
                            <span className="flex items-center gap-1 text-[11px] font-semibold text-[#536074]">
                              <Icon
                                size={12}
                                aria-label={item.format}
                                className="shrink-0"
                              />
                              {item.time}
                            </span>
                            <span className="line-clamp-2 text-xs font-semibold leading-snug text-[#172033]">
                              {item.title}
                            </span>
                            <span
                              className={`mt-1 inline-block rounded-full px-1.5 py-px text-[10px] font-bold ${STATUS_TONES[item.status]}`}
                            >
                              {STATUS_LABELS[item.status]}
                            </span>
                          </Link>
                        );
                      })}
                      {!ofDay.length && (
                        <span className="text-xs text-[#a4acb9]">—</span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      )}
    </section>
  );
}
