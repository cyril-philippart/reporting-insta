"use client";
/* eslint-disable @next/next/no-img-element -- previews of files uploaded to the app (local blob: URLs while uploading), served behind the session. */

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight, Film, Images, LoaderCircle, Plus, Square, CircleFadingPlus } from "lucide-react";
import { AccountTitle } from "./account-avatar";
import { apiFetch } from "./api-fetch";
import { useShell, type ManagedAccount } from "./app-shell";
import { PendingPlanNotice, usePendingPlan } from "./pending-plan";
import { mediaUrl, PostEditor, type EditorTarget } from "./post-editor";
import { addDays, dayKey, moveToDay, shiftAnchor, startOfDay, visibleDays, type CalendarView } from "@/lib/calendar/dates";
import { STATUS_LABELS } from "@/lib/calendar/rules";
import { POST_STATUSES, type PlannedPost, type PostFormat, type PostStatus } from "@/lib/calendar/types";

const STATUS_STYLES: Record<PostStatus, { chip: string; dot: string }> = {
  draft: { chip: "border-l-[#a3abb8] bg-[#f4f6f8]", dot: "bg-[#a3abb8]" },
  pending: { chip: "border-l-[#e39b2d] bg-[#fff6e9]", dot: "bg-[#e39b2d]" },
  changes: { chip: "border-l-[#d4553c] bg-[#fdf1ee]", dot: "bg-[#d4553c]" },
  approved: { chip: "border-l-[#2f9e62] bg-[#eef8f2]", dot: "bg-[#2f9e62]" },
  published: { chip: "border-l-[#238bd0] bg-[#eaf3fb]", dot: "bg-[#238bd0]" },
};

const FORMAT_ICONS: Record<PostFormat, typeof Film> = { Publication: Square, Carrousel: Images, Reel: Film, Story: CircleFadingPlus };

const monthTitle = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric" });
const weekdayShort = new Intl.DateTimeFormat("fr-FR", { weekday: "short" });
const dayLong = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" });
const dayShort = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" });
const hourMinute = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" });

function periodTitle(days: Date[], view: CalendarView, anchor: Date) {
  if (view === "month") return monthTitle.format(anchor);
  const first = days[0];
  const last = days[days.length - 1];
  return `${dayShort.format(first)} – ${dayShort.format(last)} ${last.getFullYear()}`;
}

/**
 * Editorial calendar for one account, or for every account (agency view). Posts are moved by
 * drag and drop on large screens; phones get a list of the days that have posts.
 */
export function Calendar({ account }: { account?: ManagedAccount }) {
  const { accounts } = useShell();
  const [view, setView] = useState<CalendarView>("month");
  const params = useSearchParams();
  // ?mois=2027-01 opens that month (after adding the editorial plan's ideas, for example).
  const [anchor, setAnchor] = useState(() => {
    const month = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(params.get("mois") ?? "");
    return month ? new Date(Number(month[1]), Number(month[2]) - 1, 1) : startOfDay(new Date());
  });
  const [posts, setPosts] = useState<PlannedPost[] | null>(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<EditorTarget | null>(null);
  const [dragged, setDragged] = useState<string | null>(null);
  const [dropDay, setDropDay] = useState<string | null>(null);

  const days = useMemo(() => visibleDays(anchor, view), [anchor, view]);
  const today = dayKey(new Date());
  const usernames = useMemo(() => new Map(accounts.map((item) => [item.id, item.username])), [accounts]);

  const load = useCallback(async () => {
    setError("");
    const params = new URLSearchParams({
      from: days[0].toISOString(),
      to: addDays(days[days.length - 1], 1).toISOString(),
      ...(account ? { accountId: account.id } : {}),
    });
    try {
      const response = await apiFetch(`/api/calendar?${params}`);
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error ?? "Calendrier indisponible.");
      setPosts(await response.json());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Calendrier indisponible.");
      setPosts([]);
    }
  }, [account, days]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const pending = usePendingPlan(account?.id);

  const byDay = useMemo(() => {
    const map = new Map<string, PlannedPost[]>();
    for (const post of posts ?? []) {
      const key = dayKey(new Date(post.scheduledAt));
      map.set(key, [...(map.get(key) ?? []), post]);
    }
    return map;
  }, [posts]);

  async function drop(day: Date) {
    const post = posts?.find((item) => item.id === dragged);
    setDragged(null);
    setDropDay(null);
    if (!post || dayKey(new Date(post.scheduledAt)) === dayKey(day)) return;
    const scheduledAt = moveToDay(post.scheduledAt, day);
    // Moved at once; put back if the server refuses.
    setPosts((current) => current?.map((item) => (item.id === post.id ? { ...item, scheduledAt } : item)) ?? null);
    const response = await apiFetch("/api/calendar", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: post.id, scheduledAt }),
    });
    if (!response.ok) {
      setError("Le post n’a pas pu être déplacé.");
      void load();
    }
  }

  function create(day?: Date) {
    const date = dayKey(day ?? (dayKey(anchor) >= today ? anchor : new Date()));
    setEditing({ date, accountId: account?.id });
  }

  const dayProps = (day: Date) => ({
    onDragOver: (event: React.DragEvent) => {
      if (!dragged) return;
      event.preventDefault();
      setDropDay(dayKey(day));
    },
    onDragLeave: () => setDropDay((current) => (current === dayKey(day) ? null : current)),
    onDrop: (event: React.DragEvent) => {
      event.preventDefault();
      void drop(day);
    },
  });

  const chip = (post: PlannedPost, size: "small" | "large") => (
    <PostChip
      key={post.id}
      post={post}
      size={size}
      username={account ? null : (usernames.get(post.accountId) ?? "compte supprimé")}
      onOpen={() => setEditing({ post })}
      onDragStart={() => setDragged(post.id)}
      onDragEnd={() => {
        setDragged(null);
        setDropDay(null);
      }}
    />
  );

  const listDays = days.filter((day) => byDay.has(dayKey(day)) && (view === "week" || day.getMonth() === anchor.getMonth()));

  return (
    <>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        {account ? (
          <AccountTitle account={account} title="Publication" subtitle="Posts prévus et leur validation" />
        ) : (
          <div>
            <h1 className="text-2xl font-bold sm:text-3xl">Calendrier</h1>
            <p className="mt-2 text-sm text-[#687386]">Tous les comptes · Posts prévus et leur validation</p>
          </div>
        )}
        <div className="flex w-full gap-2 sm:w-auto">
          <button
            type="button"
            onClick={() => create()}
            disabled={!accounts.length}
            className="flex h-10 flex-1 items-center justify-center gap-2 bg-[#172033] px-4 text-sm font-semibold text-white hover:bg-[#273550] disabled:opacity-60 sm:flex-none"
          >
            <Plus size={16} />
            Nouveau post
          </button>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex">
          <button type="button" aria-label={view === "month" ? "Mois précédent" : "Semaine précédente"} onClick={() => setAnchor(shiftAnchor(anchor, view, -1))} className={NAV_BUTTON}>
            <ChevronLeft size={18} />
          </button>
          <button type="button" aria-label={view === "month" ? "Mois suivant" : "Semaine suivante"} onClick={() => setAnchor(shiftAnchor(anchor, view, 1))} className={`${NAV_BUTTON} -ml-px`}>
            <ChevronRight size={18} />
          </button>
        </div>
        <button type="button" onClick={() => setAnchor(startOfDay(new Date()))} className="h-9 border border-[#cfd5dd] bg-white px-3 text-sm font-semibold hover:bg-[#f5f7f9]">
          Aujourd’hui
        </button>
        <h2 className="mx-1 text-lg font-bold first-letter:uppercase">{periodTitle(days, view, anchor)}</h2>
        {posts === null && <LoaderCircle size={16} className="animate-spin text-[#238bd0]" />}
        <div className="ml-auto grid grid-cols-2 border border-[#cfd5dd] bg-white">
          {(["month", "week"] as const).map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={view === item}
              onClick={() => setView(item)}
              className={`h-9 px-3 text-sm font-semibold ${view === item ? "bg-[#172033] text-white" : "text-[#536074] hover:bg-[#f5f7f9]"}`}
            >
              {item === "month" ? "Mois" : "Semaine"}
            </button>
          ))}
        </div>
      </div>

      {account && pending && (
        <div className="mb-3">
          <PendingPlanNotice accountId={account.id} pending={pending} />
        </div>
      )}

      {error && <p className="mb-3 border border-[#f3c9bf] bg-[#fdf1ee] px-3 py-2 text-sm text-[#a82c35]">{error}</p>}

      {/* Large screens: the grid. */}
      <div className="hidden border-l border-t border-[#dfe3e8] bg-white sm:block">
        <div className="grid grid-cols-7">
          {days.slice(0, 7).map((day) => (
            <div key={day.getDay()} className="border-b border-r border-[#dfe3e8] bg-[#f9fafb] px-2 py-1.5 text-xs font-semibold uppercase text-[#687386]">
              {weekdayShort.format(day).replace(".", "")}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {days.map((day) => {
            const key = dayKey(day);
            const items = byDay.get(key) ?? [];
            const outside = view === "month" && day.getMonth() !== anchor.getMonth();
            return (
              <div
                key={key}
                {...dayProps(day)}
                onClick={(event) => {
                  if (event.target === event.currentTarget) create(day);
                }}
                className={`group relative flex cursor-pointer flex-col gap-1 border-b border-r border-[#dfe3e8] p-1.5 ${view === "month" ? "min-h-28" : "min-h-[420px]"} ${
                  dropDay === key ? "bg-[#eaf3fb]" : outside ? "bg-[#fafbfc]" : "bg-white hover:bg-[#fbfcfd]"
                }`}
              >
                <span className="pointer-events-none flex items-center justify-between text-xs">
                  <span
                    className={`grid size-6 place-items-center rounded-full font-semibold ${
                      key === today ? "bg-[#238bd0] text-white" : outside ? "text-[#a3abb8]" : "text-[#536074]"
                    }`}
                  >
                    {day.getDate()}
                  </span>
                  <Plus size={14} className="text-[#a3abb8] opacity-0 group-hover:opacity-100" aria-hidden />
                </span>
                {items.map((post) => chip(post, view === "month" ? "small" : "large"))}
              </div>
            );
          })}
        </div>
      </div>

      {/* Phones: the days that have posts. */}
      <div className="grid min-w-0 gap-3 sm:hidden">
        {posts !== null && !listDays.length && (
          <div className="border border-dashed border-[#cfd5dd] bg-white py-10 text-center text-sm text-[#687386]">
            Aucun post prévu {view === "month" ? "ce mois-ci" : "cette semaine"}
          </div>
        )}
        {listDays.map((day) => (
          <section key={dayKey(day)}>
            <h3 className={`mb-1.5 text-sm font-bold first-letter:uppercase ${dayKey(day) === today ? "text-[#238bd0]" : ""}`}>{dayLong.format(day)}</h3>
            <div className="grid min-w-0 gap-1.5">{(byDay.get(dayKey(day)) ?? []).map((post) => chip(post, "large"))}</div>
          </section>
        ))}
      </div>

      <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-[#536074]">
        {POST_STATUSES.map((status) => (
          <li key={status} className="flex items-center gap-1.5">
            <span className={`size-2.5 rounded-full ${STATUS_STYLES[status].dot}`} />
            {STATUS_LABELS[status]}
          </li>
        ))}
        <li className="hidden text-[#7a8494] sm:block">· Glissez un post pour changer sa date, cliquez sur un jour pour en créer un.</li>
      </ul>

      {editing && (
        <PostEditor
          target={editing}
          accounts={account ? [account] : accounts}
          lockedAccount={Boolean(account)}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void load();
          }}
        />
      )}
    </>
  );
}

const NAV_BUTTON = "grid size-9 place-items-center border border-[#cfd5dd] bg-white hover:bg-[#f5f7f9]";

function PostChip({
  post,
  size,
  username,
  onOpen,
  onDragStart,
  onDragEnd,
}: {
  post: PlannedPost;
  size: "small" | "large";
  username: string | null;
  onOpen: () => void;
  onDragStart: () => void;
  onDragEnd: () => void;
}) {
  const Icon = FORMAT_ICONS[post.format];
  const first = post.media[0];
  const movable = post.status !== "published";
  const label = post.caption.trim() || (username ? `@${username}` : post.format);
  return (
    <button
      type="button"
      draggable={movable}
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", post.id);
        onDragStart();
      }}
      onDragEnd={onDragEnd}
      onClick={onOpen}
      title={`${STATUS_LABELS[post.status]} · ${post.format}`}
      className={`flex w-full min-w-0 items-center gap-2 border-l-[3px] text-left hover:brightness-[0.97] ${STATUS_STYLES[post.status].chip} ${
        size === "small" ? "px-1.5 py-1" : "p-2"
      } ${movable ? "cursor-grab active:cursor-grabbing" : ""}`}
    >
      <span className={`relative shrink-0 overflow-hidden bg-[#e5e9ef] ${size === "small" ? "size-7" : "size-12"}`}>
        {first?.kind === "image" ? (
          <img src={mediaUrl(first.id)} alt="" className="size-full object-cover" loading="lazy" draggable={false} />
        ) : (
          <span className="grid size-full place-items-center text-[#7a8494]">
            <Icon size={size === "small" ? 13 : 18} aria-hidden />
          </span>
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1 text-[11px] font-semibold text-[#536074]">
          {hourMinute.format(new Date(post.scheduledAt))}
          <Icon size={11} aria-hidden />
          {username && <span className="truncate font-normal">@{username}</span>}
        </span>
        <span className={`block truncate text-xs text-[#172033] ${size === "large" ? "mt-0.5" : ""}`}>{label}</span>
        {size === "large" && <span className="mt-0.5 block text-[11px] text-[#687386]">{STATUS_LABELS[post.status]}</span>}
      </span>
    </button>
  );
}

