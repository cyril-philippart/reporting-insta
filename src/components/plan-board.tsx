"use client";
/* eslint-disable @next/next/no-img-element -- Pictures of past posts come from Instagram's CDN, through a redirect. */

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import {
  BarChart3,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  Clock,
  Copy,
  Eye,
  Image as ImageIcon,
  Lightbulb,
  LoaderCircle,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Square,
  ThumbsDown,
  ThumbsUp,
  Undo2,
  X,
} from "lucide-react";
import { AccountAvatar, AccountTitle } from "./account-avatar";
import { apiFetch } from "./api-fetch";
import { AiSwitch, useAiProvider } from "./ai-switch";
import { CaptionWriter } from "./caption-writer";
import { FORMAT_COLORS, FORMAT_ICONS } from "./format-style";
import { DictateButton, DictationStatus, LISTENING_FIELD, useDictation } from "./dictation";
import type { ManagedAccount } from "./app-shell";
import type { EditorialPlan, PlanSuggestion } from "@/lib/ai/editorial-plan";
import type { Group, PerformanceSummary } from "@/lib/calendar/performance";
import { illustrationsOf, withUtm, type PlanIllustration } from "@/lib/calendar/plan-illustrations";
import type { PlanReference, SavedPlan } from "@/lib/calendar/plans";
import { addDays, dayKey, fromInputs, toInputs, visibleDays } from "@/lib/calendar/dates";
import { COUNT_LIMITS, MAX_SUGGESTIONS, suggestionKey, type PlanCounts } from "@/lib/calendar/plan-keys";
import { ideaParts, lineBreaks } from "@/lib/calendar/steps";
import type { PlannedPost, PostFormat } from "@/lib/calendar/types";

const number = new Intl.NumberFormat("fr-FR");
const perWeek = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
const DEFAULT_COUNTS: PlanCounts = { feed: 8, reels: 4, stories: 8 };
const monthLabel = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric" });
const dayLabel = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" });

function monthKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

/** This month and the next two; next month is suggested once this one is well under way. */
function monthChoices() {
  const now = new Date();
  const months = [0, 1, 2].map((offset) => new Date(now.getFullYear(), now.getMonth() + offset, 1));
  return { months, preferred: monthKey(months[now.getDate() > 20 ? 1 : 0]) };
}

const savedAt = (iso: string) =>
  new Date(iso).toLocaleString("fr-FR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

/** Notes kept with each draft: the idea, what to shoot and why (internal). */
function notesOf(post: PlanSuggestion) {
  const idea = ideaParts(post.idea);
  const prepare = idea.steps.length
    ? [`À préparer${idea.intro ? ` : ${idea.intro}` : ""}`, ...idea.steps.map((step, index) => `${index + 1}. ${step}`), idea.outro].filter(Boolean).join("\n")
    : post.idea && `À préparer : ${post.idea}`;
  return [post.title, prepare, post.why && `Pourquoi : ${post.why}`].filter(Boolean).join("\n\n");
}

/** The "Calendrier éditorial" page of an account; the ideas added open in "Publication". */
export function EditorialCalendar({ account }: { account: ManagedAccount }) {
  const router = useRouter();
  return (
    <>
      <div className="mb-5">
        <AccountTitle account={account} title="Calendrier éditorial" subtitle="Idées du mois proposées d’après ce qui marche" />
      </div>
      <PlanBoard account={account} onAdded={(month) => router.push(`/comptes/${encodeURIComponent(account.id)}/publication?mois=${month}`)} />
    </>
  );
}

/**
 * The editorial plan of one account: asks the AI for the month's editorial plan, from what worked on its latest
 * posts. The suggestions picked are added to the calendar as drafts, to finish (visuals) and
 * send to the client. The last plan of the account is kept on the server: reopening the window
 * shows it again, with what was ticked and what was already added.
 */
export function PlanBoard({ account, onAdded }: { account: ManagedAccount; onAdded: (month: string) => void }) {
  const { months, preferred } = monthChoices();
  const [month, setMonth] = useState(preferred);
  const [counts, setCounts] = useState<PlanCounts>(DEFAULT_COUNTS);
  const [context, setContext] = useState("");
  const contextDictation = useDictation(setContext);
  const ai = useAiProvider();
  const [state, setState] = useState<"opening" | "form" | "loading" | "result" | "adding">("opening");
  const [result, setResult] = useState<SavedPlan | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [done, setDone] = useState<Set<string>>(new Set());
  const [focused, setFocused] = useState<string | null>(null);
  const [illustrating, setIllustrating] = useState<string | null>(null);
  const [illustrateError, setIllustrateError] = useState({ key: "", message: "" });
  const [existing, setExisting] = useState<PlannedPost[]>([]);
  const [added, setAdded] = useState(0);
  const [adding, setAdding] = useState(0);
  const [error, setError] = useState("");
  /** What waits for a confirmation: taking suggestions back out of the calendar, or deleting the plan. */
  const [confirming, setConfirming] = useState<{ kind: "undo"; keys?: string[] } | { kind: "reset" } | null>(null);
  const [undoing, setUndoing] = useState(false);
  const [notice, setNotice] = useState("");

  const busy = state === "loading" || state === "adding" || undoing;

  /** Shows a plan (just generated or kept from last time) with the month's posts already planned. */
  async function show(plan: SavedPlan) {
    const days = monthGrid(plan.month);
    const planned = await apiFetch(
      `/api/calendar?${new URLSearchParams({ from: days[0].toISOString(), to: addDays(days[days.length - 1], 1).toISOString(), accountId: account.id })}`,
    )
      .then((answer) => (answer.ok ? answer.json() : []))
      .catch(() => []);
    setExisting(Array.isArray(planned) ? planned : []);
    setResult(plan);
    setMonth(plan.month);
    setCounts(plan.counts ?? DEFAULT_COUNTS);
    setContext(plan.context);
    setSelected(new Set(plan.selected.filter((date) => !plan.added.includes(date))));
    setDone(new Set(plan.added));
    setFocused(null);
    setState("result");
  }

  useEffect(() => {
    let live = true;
    apiFetch(`/api/calendar/plan?${new URLSearchParams({ accountId: account.id })}`)
      .then((response) => (response.ok ? response.json() : null))
      .catch(() => null)
      .then((plan: SavedPlan | null) => {
        if (!live) return;
        if (plan?.plan?.posts) void show(plan);
        else setState("form");
      });
    return () => {
      live = false;
    };
    // Once, when the window opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Rewrites one suggestion's caption (or only its hashtags) from what was written or dictated. */
  async function writeCaption(key: string, instruction: string, onlyHashtags = false) {
    const response = await apiFetch("/api/calendar/plan/caption", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accountId: account.id, key, instruction, onlyHashtags, provider: ai.provider, model: ai.model }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error ?? "La légende n’a pas pu être écrite.");
    setResult((current) =>
      current
        ? { ...current, plan: { ...current.plan, posts: current.plan.posts.map((item) => (suggestionKey(item) === key ? { ...item, caption: data.caption, hashtags: data.hashtags } : item)) } }
        : current,
    );
  }

  /** Finds free stock photos for one suggestion's visuals (only when asked). */
  async function illustrate(key: string) {
    setIllustrating(key);
    setIllustrateError({ key: "", message: "" });
    try {
      const response = await apiFetch("/api/calendar/plan/illustrations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountId: account.id, key }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "Les photos n’ont pas pu être trouvées.");
      setResult((current) => (current ? { ...current, illustrations: { ...current.illustrations, [key]: data.illustrations } } : current));
    } catch (reason) {
      setIllustrateError({ key, message: reason instanceof Error ? reason.message : "Les photos n’ont pas pu être trouvées." });
    } finally {
      setIllustrating(null);
    }
  }

  /** Remembers the ticks and the additions on the server (best effort). */
  function remember(nextSelected: Set<string>, nextAdded: string[] = [], addedPosts: Record<string, string> = {}) {
    return apiFetch("/api/calendar/plan", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accountId: account.id, selected: [...nextSelected], added: nextAdded, addedPosts }),
    })
      .then(() => undefined)
      .catch(() => undefined);
  }

  function choose(next: Set<string>) {
    setSelected(next);
    void remember(next);
  }

  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && focused) setFocused(null);
    };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  });

  async function generate(event?: React.FormEvent) {
    event?.preventDefault();
    contextDictation.stop();
    setState("loading");
    setError("");
    try {
      const response = await apiFetch("/api/calendar/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountId: account.id, month, counts, context, provider: ai.provider, model: ai.model }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "Le planning n’a pas pu être généré.");
      await show(data as SavedPlan);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Le planning n’a pas pu être généré.");
      setState("form");
    }
  }

  async function add() {
    if (!result) return;
    const posts = result.plan.posts.filter((post) => selected.has(suggestionKey(post)) && !done.has(suggestionKey(post)));
    setState("adding");
    setAdded(0);
    setAdding(posts.length);
    setError("");
    const left = new Set(selected);
    const addedNow: string[] = [];
    // The calendar post made from each suggestion, so that it can be taken back out.
    const links: Record<string, string> = {};
    try {
      for (const post of posts) {
        const response = await apiFetch("/api/calendar", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            accountId: account.id,
            format: post.format,
            caption: post.caption,
            hashtags: post.hashtags,
            notes: notesOf(post),
            status: "draft",
            scheduledAt: fromInputs(post.date, post.time),
            mediaIds: [],
          }),
        });
        const created = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(created.error ?? "Un post n’a pas pu être ajouté.");
        if (typeof created.id === "string") links[suggestionKey(post)] = created.id;
        left.delete(suggestionKey(post));
        addedNow.push(suggestionKey(post));
        setAdded(addedNow.length);
        setDone((current) => new Set(current).add(suggestionKey(post)));
        setSelected(new Set(left));
      }
      await remember(left, addedNow, links);
      setState("result");
      onAdded(result.month);
    } catch (reason) {
      if (addedNow.length) await remember(left, addedNow, links);
      setError(`${reason instanceof Error ? reason.message : "Un post n’a pas pu être ajouté."} Les posts déjà ajoutés sont dans le calendrier.`);
      setState("result");
    }
  }

  /** Takes suggestions back out of the calendar (all, or the keys given), or deletes the whole plan. */
  async function undo(action: NonNullable<typeof confirming>) {
    setConfirming(null);
    setUndoing(true);
    setError("");
    setNotice("");
    try {
      const response = await apiFetch("/api/calendar/plan/undo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountId: account.id, ...(action.kind === "reset" ? { reset: true } : { keys: action.keys }) }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string; plan?: SavedPlan | null; removed?: number; kept?: number };
      if (!response.ok) throw new Error(data.error ?? "L’opération n’a pas pu aboutir.");
      const removed = data.removed ?? 0;
      const kept = data.kept ?? 0;
      const parts = [
        removed ? `${removed} contenu${removed > 1 ? "s" : ""} retiré${removed > 1 ? "s" : ""} du calendrier.` : "",
        kept ? `${kept} déjà publié${kept > 1 ? "s" : ""}, gardé${kept > 1 ? "s" : ""} dans le calendrier.` : "",
      ].filter(Boolean);
      if (action.kind === "reset" || !data.plan) {
        setResult(null);
        setSelected(new Set());
        setDone(new Set());
        setExisting([]);
        setFocused(null);
        setContext("");
        setCounts(DEFAULT_COUNTS);
        setState("form");
        setNotice(["Planning réinitialisé.", ...parts].join(" "));
      } else {
        await show(data.plan);
        setNotice(parts.join(" ") || "Rien à retirer du calendrier.");
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "L’opération n’a pas pu aboutir.");
    } finally {
      setUndoing(false);
    }
  }

  const toggle = (key: string) => {
    if (done.has(key)) return;
    const next = new Set(selected);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    choose(next);
  };
  const remaining = result ? result.plan.posts.filter((post) => !done.has(suggestionKey(post))) : [];
  const total = counts.feed + counts.reels + counts.stories;
  /** The account's past posts the AI points at for this suggestion, with their picture URL. */
  const examplesOf = (post: PlanSuggestion): Example[] =>
    (post.examples ?? []).flatMap((id) => {
      const reference = result?.references?.find((item) => item.id === id);
      return reference ? [{ ...reference, picture: `/api/calendar/plan/picture?${new URLSearchParams({ accountId: account.id, id })}` }] : [];
    });

  return (
    <section aria-labelledby="plan-title" className="border border-[#e5e9ef] bg-white">
        <div className="border-b border-[#e5e9ef] px-5 py-4">
          <h2 id="plan-title" className="flex items-center gap-2 text-lg font-bold">
            <Sparkles size={18} className="text-[#238bd0]" />
            Planning proposé par l’IA
          </h2>
          <p className="mt-1 text-sm text-[#687386]">À partir de ce qui a marché sur les derniers posts de @{account.username}. Les idées retenues passent dans Publication, en brouillon.</p>
        </div>

        {state === "opening" && (
          <p className="flex items-center gap-2 p-5 text-sm text-[#687386]">
            <LoaderCircle size={16} className="animate-spin" />
            Chargement…
          </p>
        )}

        {(state === "form" || state === "loading") && (
          <form onSubmit={generate} className="relative grid gap-5 p-5" aria-busy={state === "loading"}>
            {state === "loading" && <GeneratingOverlay month={monthLabel.format(months.find((date) => monthKey(date) === month) ?? new Date())} total={total} ai={ai.label} />}
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_420px]">
              <div className="grid content-start gap-5">
                <label className={LABEL}>
                  Mois
                  <span className="mt-2 grid max-w-xs">
                    <select
                      value={month}
                      onChange={(event) => setMonth(event.target.value)}
                      disabled={busy}
                      className={`${INPUT} cursor-pointer appearance-none pr-14 [grid-area:1/1] first-letter:uppercase`}
                    >
                      {months.map((date) => (
                        <option key={monthKey(date)} value={monthKey(date)}>
                          {monthLabel.format(date)}
                        </option>
                      ))}
                    </select>
                    {/* The arrow, set apart from the month by a line (laid over the select, not "relative": globals.css pads those). */}
                    <span className="pointer-events-none grid w-11 place-items-center self-stretch justify-self-end border-l border-[#cfd5dd] text-[#536074] [grid-area:1/1]" aria-hidden>
                      <ChevronDown size={16} />
                    </span>
                  </span>
                </label>
                <div className={LABEL}>
                  <label htmlFor="plan-context">
                    Contexte du mois <span className="font-normal normal-case">(facultatif)</span>
                  </label>
                  <textarea
                    id="plan-context"
                    value={contextDictation.shown(context)}
                    onChange={(event) => setContext(event.target.value)}
                    readOnly={contextDictation.listening}
                    disabled={busy}
                    rows={5}
                    className={`${INPUT} mt-2 h-auto py-2 leading-relaxed ${contextDictation.listening ? LISTENING_FIELD : ""}`}
                    placeholder={`${contextDictation.supported ? "Racontez le mois avec Dicter, ou écrivez. " : ""}Temps forts, promotions, nouveautés, fermetures… Ex. : galette des rois à partir du 2, soldes le 14, fermeture du 5 au 8.`}
                  />
                  <div className="mt-2 flex flex-wrap items-center gap-3 normal-case">
                    <DictateButton dictation={contextDictation} disabled={busy} />
                    <AiSwitch ai={ai} disabled={busy} />
                  </div>
                  <DictationStatus dictation={contextDictation} />
                </div>
              </div>

              <div className={LABEL} role="group" aria-label="Contenus du mois">
                Contenus du mois
                <div className="mt-2 divide-y divide-[#e5e9ef] border border-[#cfd5dd] bg-white font-normal normal-case">
                  <Counter format="Carrousel" label="Publications et carrousels" hint="L’IA choisit photo seule ou carrousel" value={counts.feed} max={COUNT_LIMITS.feed} disabled={busy} onChange={(feed) => setCounts({ ...counts, feed })} />
                  <Counter format="Reel" label="Reels" value={counts.reels} max={COUNT_LIMITS.reels} disabled={busy} onChange={(reels) => setCounts({ ...counts, reels })} />
                  <Counter format="Story" label="Stories" hint="Au plus une par jour" value={counts.stories} max={COUNT_LIMITS.stories} disabled={busy} onChange={(stories) => setCounts({ ...counts, stories })} />
                  <p className="flex items-baseline justify-between gap-3 bg-[#f9fafb] px-4 py-3 text-sm font-normal text-[#536074]">
                    <span>
                      Environ {perWeek.format((counts.feed + counts.reels) / 4.3)} post{counts.feed + counts.reels >= 2 * 4.3 ? "s" : ""} et {perWeek.format(counts.stories / 4.3)} stor{counts.stories >= 2 * 4.3 ? "ies" : "y"} par semaine
                    </span>
                    <b className="whitespace-nowrap text-[#172033]">
                      {total} contenu{total > 1 ? "s" : ""}
                    </b>
                  </p>
                </div>
              </div>
            </div>
            {error && (
              <p className="flex gap-2 border border-[#f3c9bf] bg-[#fdf1ee] px-3 py-2.5 text-sm text-[#a82c35]">
                <CircleAlert size={16} className="mt-0.5 shrink-0" />
                {error}
              </p>
            )}
            <div className="flex flex-col-reverse gap-2 border-t border-[#e5e9ef] pt-4 sm:flex-row sm:items-center sm:justify-end">
              {state !== "loading" && result && <p className="text-sm text-[#687386] sm:mr-auto">Le nouveau planning remplacera celui du {savedAt(result.createdAt)}.</p>}
              {result && (
                <button type="button" onClick={() => setState("result")} disabled={busy} className="h-10 px-4 text-sm font-semibold text-[#536074] hover:bg-[#f1f3f5] disabled:opacity-50">
                  Revenir au planning
                </button>
              )}
              <button disabled={busy || total < 1 || total > MAX_SUGGESTIONS} className="flex h-10 items-center justify-center gap-2 bg-[#172033] px-5 text-sm font-semibold text-white hover:bg-[#273550] disabled:opacity-60">
                {busy ? <LoaderCircle size={16} className="animate-spin" /> : <Sparkles size={16} />}
                {busy ? "Génération…" : "Générer"}
              </button>
            </div>
          </form>
        )}

        {result && (state === "result" || state === "adding") && (
          <div className="grid gap-5 p-5">
            <Analysis summary={result.summary} plan={result.plan} />

            <section>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold first-letter:uppercase">
                    {planTotals(result.plan.posts)} · {monthLabel.format(new Date(`${result.month}-01T12:00:00`))}
                  </h3>
                  <p className="mt-0.5 text-xs text-[#687386]">
                    Proposé le {savedAt(result.createdAt)}
                    {done.size > 0 && ` · ${done.size} déjà ajouté${done.size > 1 ? "s" : ""} au calendrier · `}
                    {done.size > 0 && (
                      <button
                        type="button"
                        onClick={() => setConfirming({ kind: "undo" })}
                        disabled={busy}
                        className="inline-flex items-center gap-1 font-semibold text-[#238bd0] hover:underline disabled:opacity-50"
                      >
                        <Undo2 size={12} />
                        Annuler l’ajout
                      </button>
                    )}
                  </p>
                  {notice && <p className="mt-1 text-xs font-semibold text-[#1f6b41]">{notice}</p>}
                </div>
                <div className="flex gap-3 text-sm font-semibold text-[#238bd0]">
                  <button type="button" onClick={() => choose(new Set(remaining.map(suggestionKey)))} disabled={busy || !remaining.length}>
                    Tout cocher
                  </button>
                  <button type="button" onClick={() => choose(new Set())} disabled={busy}>
                    Tout décocher
                  </button>
                </div>
              </div>
              <div className="hidden lg:block">
                <PlanMonth
                  month={result.month}
                  done={done}
                  posts={result.plan.posts}
                  existing={existing}
                  selected={selected}
                  focused={focused}
                  disabled={busy}
                  onFocus={setFocused}
                  onToggle={toggle}
                />
              </div>
              {(() => {
                const posts = result.plan.posts;
                const index = posts.findIndex((item) => suggestionKey(item) === focused);
                if (index < 0) return null;
                const post = posts[index];
                const key = suggestionKey(post);
                return (
                  <PostDetails
                    key={key}
                    account={account}
                    post={post}
                    examples={examplesOf(post)}
                    illustrations={illustrationsOf(result, key)}
                    illustrating={illustrating === key}
                    illustrateError={illustrateError.key === key ? illustrateError.message : ""}
                    onIllustrate={() => void illustrate(key)}
                    onWriteCaption={(instruction, onlyHashtags) => writeCaption(key, instruction, onlyHashtags)}
                    position={`${index + 1} / ${posts.length}`}
                    checked={selected.has(key)}
                    done={done.has(key)}
                    disabled={busy}
                    onToggle={() => toggle(key)}
                    onRemove={() => setConfirming({ kind: "undo", keys: [key] })}
                    onPrevious={index > 0 ? () => setFocused(suggestionKey(posts[index - 1])) : undefined}
                    onNext={index < posts.length - 1 ? () => setFocused(suggestionKey(posts[index + 1])) : undefined}
                    onClose={() => setFocused(null)}
                  />
                );
              })()}
              <ul className="grid gap-2 lg:hidden">
                {result.plan.posts.map((post) => (
                  <MobileRow
                    key={suggestionKey(post)}
                    post={post}
                    checked={selected.has(suggestionKey(post))}
                    done={done.has(suggestionKey(post))}
                    disabled={busy}
                    onToggle={() => toggle(suggestionKey(post))}
                    onOpen={() => setFocused(suggestionKey(post))}
                  />
                ))}
              </ul>
            </section>

            {error && <p className="text-sm text-[#a82c35]">{error}</p>}
            <div className="sticky bottom-0 -mx-5 -mb-5 flex flex-col-reverse gap-2 border-t border-[#e5e9ef] bg-white px-5 py-4 sm:flex-row sm:items-center">
              <p className="hidden text-xs text-[#687386] sm:mr-auto sm:block">Ajoutés comme brouillons : il restera les visuels à déposer avant l’envoi au client.</p>
              <button type="button" onClick={() => setState("form")} disabled={busy} className="flex h-10 items-center justify-center gap-2 whitespace-nowrap px-4 text-sm font-semibold text-[#536074] hover:bg-[#f1f3f5] disabled:opacity-50">
                <RefreshCw size={15} />
                Nouveau planning
              </button>
              <button
                type="button"
                onClick={() => setConfirming({ kind: "reset" })}
                disabled={busy}
                className="flex h-10 items-center justify-center gap-2 whitespace-nowrap px-4 text-sm font-semibold text-[#b3412b] hover:bg-[#fdf1ee] disabled:opacity-50"
              >
                {undoing ? <LoaderCircle size={15} className="animate-spin" /> : <RotateCcw size={15} />}
                Réinitialiser
              </button>
              <button
                type="button"
                onClick={add}
                disabled={busy || !selected.size}
                className="flex h-10 items-center justify-center gap-2 whitespace-nowrap bg-[#172033] px-5 text-sm font-semibold text-white hover:bg-[#273550] disabled:opacity-60"
              >
                {state === "adding" ? <LoaderCircle size={16} className="animate-spin" /> : <Check size={16} />}
                {state === "adding" ? `Ajout ${added} / ${adding}…` : `Ajouter ${selected.size} contenu${selected.size > 1 ? "s" : ""} au calendrier`}
              </button>
            </div>
          </div>
        )}
      {confirming && (
        <ConfirmDialog
          title={
            confirming.kind === "reset"
              ? "Réinitialiser le planning ?"
              : confirming.keys
                ? "Retirer ce contenu du calendrier ?"
                : `Retirer les ${done.size} contenu${done.size > 1 ? "s" : ""} ajouté${done.size > 1 ? "s" : ""} ?`
          }
          confirmLabel={confirming.kind === "reset" ? "Tout réinitialiser" : "Retirer du calendrier"}
          onCancel={() => setConfirming(null)}
          onConfirm={() => void undo(confirming)}
        >
          {confirming.kind === "reset" ? (
            <>
              Le planning proposé est supprimé
              {done.size > 0 && `, et ses ${done.size} contenu${done.size > 1 ? "s" : ""} ajouté${done.size > 1 ? "s" : ""} sont retirés du calendrier`}. Vous repartez du formulaire.
            </>
          ) : (
            <>
              {confirming.keys
                ? "Le post est retiré du calendrier Publication et l’idée redevient « à valider » dans ce planning, cochée, prête à être ajoutée de nouveau."
                : "Les posts sont retirés du calendrier Publication et les idées redeviennent « à valider » dans ce planning, cochées, prêtes à être ajoutées de nouveau."}
            </>
          )}
          {(confirming.kind === "reset" ? done.size > 0 : true) && (
            <span className="mt-2 block text-[#a15c00]">Les visuels déposés et les modifications faites dans Publication seront perdus. Les posts déjà publiés restent.</span>
          )}
        </ConfirmDialog>
      )}
    </section>
  );
}

/** A small confirmation window over the page. */
const GENERATING_STEPS = ["Analyse des derniers posts", "Choix des formats et des dates", "Rédaction des idées et des légendes"];

/** Laid over the form while the plan is written: the form stays visible, blurred, behind a small card. */
function GeneratingOverlay({ month, total, ai }: { month: string; total: number; ai: string }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const started = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);
  // The steps are paced on the usual duration (one to two minutes); the last one waits for the answer.
  const step = seconds < 15 ? 0 : seconds < 40 ? 1 : 2;
  const elapsed = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

  return (
    <div className="absolute inset-0 z-20 grid place-items-center bg-white/60 p-4 backdrop-blur-[3px]" role="status" aria-live="polite">
      <div className="w-full max-w-[380px] border border-[#dfe4ea] bg-white px-5 py-4 shadow-[0_12px_32px_rgba(23,32,51,0.14)]">
        <p className="flex items-center gap-2.5 text-sm font-bold text-[#172033]">
          <LoaderCircle size={18} className="shrink-0 animate-spin text-[#238bd0]" />
          <span className="first-letter:uppercase">Génération du planning de {month}</span>
        </p>
        <p className="mt-1.5 text-xs leading-relaxed text-[#687386]">
          {ai} prépare {total} contenu{total > 1 ? "s" : ""}. Comptez une à deux minutes, vous pouvez rester sur la page.
        </p>
        <ol className="mt-3 grid gap-1.5 text-xs">
          {GENERATING_STEPS.map((label, index) => (
            <li key={label} className={`flex items-center gap-2 ${index < step ? "text-[#1f7a4d]" : index === step ? "font-semibold text-[#172033]" : "text-[#9aa4b2]"}`}>
              {index < step ? <Check size={14} className="shrink-0" /> : index === step ? <LoaderCircle size={14} className="shrink-0 animate-spin" /> : <span className="grid size-3.5 shrink-0 place-items-center"><span className="size-1.5 rounded-full bg-current" /></span>}
              {label}
            </li>
          ))}
        </ol>
        <div className="mt-3.5 flex items-center gap-3">
          <div className="h-1 flex-1 overflow-hidden bg-[#e5e9ef]">
            <div className="h-full bg-[#238bd0] transition-[width] duration-1000 ease-linear" style={{ width: `${Math.min(95, (seconds / 90) * 100)}%` }} />
          </div>
          <span className="text-[11px] tabular-nums text-[#687386]">{elapsed}</span>
        </div>
      </div>
    </div>
  );
}

export function ConfirmDialog({ title, confirmLabel, children, onCancel, onConfirm }: { title: string; confirmLabel: string; children: React.ReactNode; onCancel: () => void; onConfirm: () => void }) {
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCancel();
    };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [onCancel]);
  return createPortal(
    <div className="fixed inset-0 z-[70] grid place-items-center bg-[#172033]/40 p-4" onClick={(event) => event.target === event.currentTarget && onCancel()}>
      <div role="alertdialog" aria-modal="true" aria-label={title} className="w-full max-w-md bg-white p-5 shadow-[0_20px_60px_rgba(23,32,51,0.25)]">
        <h3 className="text-base font-bold text-[#172033]">{title}</h3>
        <p className="mt-2 text-sm leading-relaxed text-[#536074]">{children}</p>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onCancel} className="h-10 px-4 text-sm font-semibold text-[#536074] hover:bg-[#f1f3f5]">
            Annuler
          </button>
          <button type="button" onClick={onConfirm} autoFocus className="h-10 bg-[#b3412b] px-4 text-sm font-semibold text-white hover:bg-[#99361f]">
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** "8 posts, 4 reels et 8 stories". */
function planTotals(posts: PlanSuggestion[]) {
  const feed = posts.filter((post) => post.format === "Publication" || post.format === "Carrousel").length;
  const reels = posts.filter((post) => post.format === "Reel").length;
  const stories = posts.filter((post) => post.format === "Story").length;
  const parts = [
    feed && `${feed} post${feed > 1 ? "s" : ""}`,
    reels && `${reels} reel${reels > 1 ? "s" : ""}`,
    stories && `${stories} stor${stories > 1 ? "ies" : "y"}`,
  ].filter(Boolean) as string[];
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} et ${parts[parts.length - 1]} proposés` : `${parts[0] ?? "Aucun contenu"} proposé${posts.length > 1 ? "s" : ""}`;
}

/** One kind's row: its color and name, then a small minus / number / plus. */
function Counter({ format, label, hint, value, max, disabled, onChange }: { format: PostFormat; label: string; hint?: string; value: number; max: number; disabled: boolean; onChange: (value: number) => void }) {
  const Icon = FORMAT_ICONS[format];
  const STEP = "grid size-8 place-items-center text-base font-semibold text-[#172033] hover:bg-[#f1f3f5] disabled:opacity-30";
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <span className={`size-2.5 shrink-0 rounded-full ${FORMAT_COLORS[format].dot}`} aria-hidden />
      <Icon size={16} className="shrink-0 text-[#536074]" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-[#172033]">{label}</span>
        {hint && <span className="block text-xs text-[#7a8494]">{hint}</span>}
      </span>
      <span className="flex shrink-0 items-center rounded-[6px] border border-[#cfd5dd]">
        <button type="button" onClick={() => onChange(Math.max(0, value - 1))} disabled={disabled || value <= 0} aria-label={`${label} : un de moins`} className={STEP}>
          −
        </button>
        <input
          type="number"
          min={0}
          max={max}
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(Math.max(0, Math.min(max, Math.round(Number(event.target.value) || 0))))}
          aria-label={label}
          className="h-8 w-10 border-x border-[#cfd5dd] text-center text-sm font-bold text-[#172033] outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
        />
        <button type="button" onClick={() => onChange(Math.min(max, value + 1))} disabled={disabled || value >= max} aria-label={`${label} : un de plus`} className={STEP}>
          +
        </button>
      </span>
    </div>
  );
}

const LABEL = "block text-xs font-semibold uppercase text-[#687386]";
const INPUT = "h-10 w-full border border-[#cfd5dd] bg-white px-3 text-sm font-normal normal-case text-[#172033] outline-none focus:border-[#238bd0] disabled:bg-[#f5f7f9]";

/** Best groups first, only those with at least two posts (one post proves nothing). */
function leaders(groups: Group[]) {
  return groups.filter((group) => group.posts >= 2 && group.views !== null).sort((a, b) => (b.views ?? 0) - (a.views ?? 0)).slice(0, 2);
}

function Analysis({ summary, plan }: { summary: PerformanceSummary; plan: EditorialPlan }) {
  const days = leaders(summary.byWeekday);
  const times = leaders(summary.byTime);
  return (
    // Folded by default: the month's posts are what matters.
    <details className="group border border-[#e5e9ef]">
      <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 hover:bg-[#f9fafb] [&::-webkit-details-marker]:hidden">
        <BarChart3 size={18} className="shrink-0 text-[#238bd0]" aria-hidden />
        <span className="min-w-0 flex-1">
          <b className="block text-sm">Analyse du compte</b>
          <span className="block text-xs text-[#687386]">
            {summary.posts} posts analysés · ce qui marche, ce qui marche moins et recommandations
          </span>
        </span>
        <ChevronDown size={18} className="shrink-0 text-[#687386] transition-transform group-open:rotate-180" aria-hidden />
      </summary>
    <section className="grid gap-4 border-t border-[#e5e9ef] p-4">
      <p className="text-sm text-[#536074]">
        Analyse de <b>{summary.posts} posts</b>
        {summary.since && <> publiés depuis le {new Date(summary.since).toLocaleDateString("fr-FR")}</>} · rythme actuel : {String(summary.postsPerWeek).replace(".", ",")} post
        {summary.postsPerWeek >= 2 ? "s" : ""} par semaine.
      </p>
      <div className="overflow-x-auto border border-[#e5e9ef]">
        <table className="w-full min-w-[420px] text-sm">
          <thead className="bg-[#f9fafb] text-left text-xs uppercase text-[#687386]">
            <tr>
              <th className="px-3 py-2 font-semibold">Format</th>
              <th className="px-3 py-2 text-right font-semibold">Posts</th>
              <th className="px-3 py-2 text-right font-semibold">Vues moyennes</th>
              <th className="px-3 py-2 text-right font-semibold">Interactions moyennes</th>
              <th className="px-3 py-2 text-right font-semibold">Pour 100 vues</th>
            </tr>
          </thead>
          <tbody>
            {summary.byFormat.map((group) => (
              <tr key={group.label} className="border-t border-[#e5e9ef]">
                <td className="px-3 py-2 font-semibold">{group.label}</td>
                <td className="px-3 py-2 text-right">{group.posts}</td>
                <td className="px-3 py-2 text-right">{group.views === null ? "—" : number.format(group.views)}</td>
                <td className="px-3 py-2 text-right">{group.interactions === null ? "—" : number.format(group.interactions)}</td>
                <td className="px-3 py-2 text-right">{group.engagement === null ? "—" : `${String(group.engagement).replace(".", ",")}`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {(days.length > 0 || times.length > 0) && (
        <p className="text-sm text-[#536074]">
          Le plus de vues : <b>{[...days, ...times].map((group) => group.label).join(", ")}</b>.
        </p>
      )}
      <div className="grid gap-3 md:grid-cols-3">
        <Findings title="Ce qui marche" icon={ThumbsUp} tone="border-[#b7e0c6] bg-[#eef8f2] text-[#1f6b41]" items={plan.analysis.works} />
        <Findings title="Ce qui marche moins" icon={ThumbsDown} tone="border-[#f5d9b0] bg-[#fff6e9] text-[#8a4b00]" items={plan.analysis.weaker} />
        <Findings title="Recommandations" icon={Lightbulb} tone="border-[#c9dff0] bg-[#eef5fa] text-[#1f5f8b]" items={plan.analysis.recommendations} />
      </div>
    </section>
    </details>
  );
}

function Findings({ title, icon: Icon, tone, items }: { title: string; icon: typeof ThumbsUp; tone: string; items: string[] }) {
  return (
    <div className={`border p-3 ${tone}`}>
      <h4 className="mb-2 flex items-center gap-1.5 text-sm font-bold">
        <Icon size={15} aria-hidden />
        {title}
      </h4>
      <ul className="grid gap-1.5 text-sm text-[#172033]">
        {items.length ? items.map((item) => <li key={item}>• {item}</li>) : <li className="text-[#687386]">Rien de notable.</li>}
      </ul>
    </div>
  );
}

/** One suggestion opened from the month grid, over the plan. */
type Example = PlanReference & { picture: string };

/** What one step of the idea is called, by format. */
const STEP_NAMES: Record<PostFormat, string> = { Publication: "Étape", Carrousel: "Visuel", Reel: "Plan", Story: "Écran" };
const PREPARE_HINTS: Record<PostFormat, (count: number) => string> = {
  Publication: () => "La photo à réaliser",
  Carrousel: (count) => (count ? `${count} visuels, dans l’ordre du carrousel` : "Le contenu du carrousel"),
  Reel: (count) => (count ? `${count} plans à filmer, dans l’ordre du montage` : "Ce qu’il faut filmer"),
  Story: (count) => (count ? `${count} écrans, dans l’ordre` : "Ce qu’il faut montrer"),
};

function FormatBadge({ format }: { format: PostFormat }) {
  const Icon = FORMAT_ICONS[format];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${FORMAT_COLORS[format].badge}`}>
      <Icon size={13} aria-hidden />
      {format}
    </span>
  );
}

/** One numbered step of the post's preparation. */
function Step({ number, title, hint, action, last, children }: { number: number; title: string; hint?: string; action?: React.ReactNode; last?: boolean; children: React.ReactNode }) {
  return (
    <section className={`relative pl-11 ${last ? "" : "pb-7"}`}>
      {!last && <span className="absolute bottom-0 left-[15px] top-9 w-px bg-[#e5e9ef]" aria-hidden />}
      <span className="absolute left-0 top-0 grid size-8 place-items-center rounded-full bg-[#172033] text-sm font-bold text-white">{number}</span>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="pt-1 text-base font-bold text-[#172033]">{title}</h3>
          {hint && <p className="mt-0.5 text-sm text-[#687386]">{hint}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

/** One suggestion opened from the month: its visuals first, then examples, caption and why. */
function PostDetails({
  account,
  post,
  examples,
  illustrations,
  illustrating,
  illustrateError,
  onIllustrate,
  onWriteCaption,
  position,
  checked,
  done,
  onRemove,
  disabled,
  onToggle,
  onPrevious,
  onNext,
  onClose,
}: {
  account: ManagedAccount;
  post: PlanSuggestion;
  examples: Example[];
  /** Photos of the visuals, in order (empty until searched), with their credit. */
  illustrations: PlanIllustration[];
  illustrating: boolean;
  illustrateError: string;
  onIllustrate: () => void;
  onWriteCaption: (instruction: string, onlyHashtags?: boolean) => Promise<void>;
  position: string;
  checked: boolean;
  done: boolean;
  onRemove: () => void;
  disabled: boolean;
  onToggle: () => void;
  onPrevious?: () => void;
  onNext?: () => void;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const { intro, steps, outro } = ideaParts(post.idea);
  const visuals = (steps.length ? steps : [post.idea || post.title]).slice(0, 10);
  const captionText = lineBreaks(post.caption);
  const caption = [captionText, post.hashtags].filter(Boolean).join("\n\n");
  const NAV = "flex h-10 items-center gap-1.5 border border-[#cfd5dd] bg-white px-3 text-sm font-semibold hover:bg-[#f5f7f9] disabled:opacity-40";
  const single = visuals.length === 1;
  const story = post.format === "Story";
  const vertical = story || post.format === "Reel";
  const [shown, setShown] = useState(0);

  async function copy() {
    await navigator.clipboard?.writeText(caption).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  // In <body>: the page's layout would otherwise clip this "fixed" layer.
  return createPortal(
    <div className="fixed inset-0 z-[70] grid place-items-center bg-[#101828]/45 sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="post-details-title"
        onClick={(event) => event.stopPropagation()}
        className="flex h-dvh w-full max-w-[1480px] flex-col bg-white shadow-[0_24px_70px_rgba(16,24,40,0.3)] sm:h-[calc(100dvh-2rem)] sm:rounded-[8px]"
      >
        {/* Header: what and when, in the format's color. */}
        <div className={`flex items-start gap-4 border-b border-t-4 border-b-[#e5e9ef] px-5 py-4 sm:rounded-t-[8px] sm:px-6 ${FORMAT_COLORS[post.format].top}`}>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#687386]">
              <FormatBadge format={post.format} />
              <span>Post {position}</span>
              {done && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#e8f3ec] px-2.5 py-1 font-bold text-[#1f6b41]">
                  <CircleCheck size={13} aria-hidden />
                  Déjà dans Publication
                </span>
              )}
            </div>
            <h2 id="post-details-title" className="mt-2 text-xl font-bold sm:text-2xl">
              {post.title}
            </h2>
            <p className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-[#536074]">
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays size={15} aria-hidden />
                <span className="first-letter:uppercase">{dayLabel.format(new Date(`${post.date}T12:00:00`))}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Clock size={15} aria-hidden />
                {post.time.replace(":", " h ")}
              </span>
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fermer le détail" className="grid size-9 shrink-0 place-items-center text-[#687386] hover:bg-[#f1f3f5]">
            <X size={20} />
          </button>
        </div>

        {/* Left: the post as it will look on Instagram. Right: the steps to prepare it. */}
        <div className="grid min-h-0 flex-1 overflow-y-auto lg:grid-cols-[minmax(0,560px)_minmax(0,1fr)] lg:overflow-hidden">
          <div className="border-b border-[#e5e9ef] bg-[#f6f7f9] p-5 sm:p-6 lg:overflow-y-auto lg:border-b-0 lg:border-r">
            <p className="mb-3 text-center text-xs font-bold uppercase tracking-wide text-[#7a8494]">Aperçu sur Instagram</p>
            <div
              className={`mx-auto w-full overflow-hidden rounded-[10px] border border-[#dbdbdb] bg-white shadow-[0_8px_24px_rgba(16,24,40,0.08)] ${vertical ? "max-w-[400px]" : "max-w-[480px]"}`}
              style={{ fontFamily: INSTAGRAM_FONT }}
            >
              <div className="flex items-center gap-2.5 px-3 py-2.5">
                <AccountAvatar accountId={account.id} className="size-8" iconSize={15} />
                <b className="min-w-0 flex-1 truncate text-sm">{account.username}</b>
                <FormatBadge format={post.format} />
              </div>
              <div className={`relative bg-[#f2f3f5] ${vertical ? "aspect-[9/16]" : "aspect-[4/5]"}`}>
                {illustrations[shown] && !illustrating ? (
                  <img src={illustrations[shown].src} alt={`Illustration du visuel ${shown + 1} : ${visuals[shown]}`} className="size-full object-cover" />
                ) : (
                  <div className="grid size-full place-items-center bg-[repeating-linear-gradient(135deg,#f6f7f9_0_12px,#eef1f5_12px_24px)] p-8 text-center">
                    {illustrating ? (
                      <LoaderCircle size={26} className="animate-spin text-[#238bd0]" />
                    ) : (
                      <span className="grid justify-items-center gap-2 text-[#536074]">
                        <ImageIcon size={28} aria-hidden className="text-[#9aa3b2]" />
                        <span className="text-[11px] font-bold uppercase tracking-wide text-[#7a8494]">{single ? (story ? "La story" : post.format === "Reel" ? "Le reel" : "La photo") : `${STEP_NAMES[post.format]} ${shown + 1}`}</span>
                        <span className="text-sm first-letter:uppercase">{visuals[shown]}</span>
                      </span>
                    )}
                  </div>
                )}
                {!single && (
                  <>
                    <span className="absolute right-2.5 top-2.5 rounded-full bg-black/60 px-2 py-0.5 text-xs font-semibold text-white">
                      {shown + 1}/{visuals.length}
                    </span>
                    {shown > 0 && (
                      <button type="button" onClick={() => setShown(shown - 1)} aria-label="Visuel précédent" className="absolute left-2 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-[#172033] shadow hover:bg-white">
                        <ChevronLeft size={18} />
                      </button>
                    )}
                    {shown < visuals.length - 1 && (
                      <button type="button" onClick={() => setShown(shown + 1)} aria-label="Visuel suivant" className="absolute right-2 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-[#172033] shadow hover:bg-white">
                        <ChevronRight size={18} />
                      </button>
                    )}
                  </>
                )}
                {story && captionText && illustrations[shown] && !illustrating && (
                  <p className="absolute inset-x-6 top-1/2 -translate-y-1/2 whitespace-pre-line rounded-[6px] bg-black/55 px-3 py-2 text-center text-sm font-semibold leading-snug text-white">{captionText}</p>
                )}
                {illustrations[shown] && !illustrating && (
                  <p className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/60 to-transparent px-3 pb-2 pt-6 text-[10px] text-white/90">
                    Photo :{" "}
                    <a href={withUtm(illustrations[shown].photographerUrl)} target="_blank" rel="noreferrer" className="underline hover:text-white">
                      {illustrations[shown].photographer}
                    </a>{" "}
                    /{" "}
                    <a href={withUtm(illustrations[shown].url)} target="_blank" rel="noreferrer" className="underline hover:text-white">
                      Unsplash
                    </a>
                  </p>
                )}
              </div>
              {!single && (
                <div className="flex justify-center gap-1 pt-2.5">
                  {visuals.map((_, index) => (
                    <button
                      key={index}
                      type="button"
                      onClick={() => setShown(index)}
                      aria-label={`Voir le visuel ${index + 1}`}
                      className={`size-1.5 rounded-full ${index === shown ? "bg-[#0095f6]" : "bg-[#c7c9cc]"}`}
                    />
                  ))}
                </div>
              )}
              {story ? (
                <div className="px-3 pb-4 pt-2.5 text-sm leading-relaxed text-[#0f1419]">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-[#7a8494]">Texte sur la story</p>
                  <p className="mt-1 whitespace-pre-line">{captionText || "—"}</p>
                </div>
              ) : (
                <div className="px-3 pb-4 pt-2.5 text-sm leading-relaxed text-[#0f1419]">
                  <p className="whitespace-pre-line">
                    <b>{account.username}</b> {captionText}
                  </p>
                  {post.hashtags && <p className="mt-2 text-[#00376b]">{post.hashtags}</p>}
                </div>
              )}
            </div>
            <div className="mx-auto mt-3 flex max-w-[480px] justify-center">
              <button type="button" onClick={copy} className="inline-flex h-9 items-center gap-1.5 border border-[#cfd5dd] bg-white px-3 text-sm font-semibold hover:bg-[#f5f7f9]">
                {copied ? <Check size={15} className="text-[#1f8a4c]" /> : <Copy size={15} />}
                {copied ? (story ? "Texte copié" : "Légende copiée") : story ? "Copier le texte" : "Copier la légende"}
              </button>
            </div>
          </div>

          <div className="min-w-0 p-5 sm:p-6 lg:overflow-y-auto">
            {post.why && (
              <p className="mb-6 flex gap-2.5 rounded-[8px] bg-[#eef5fa] p-3.5 text-sm text-[#172033]">
                <Lightbulb size={17} className="mt-0.5 shrink-0 text-[#1f5f8b]" aria-hidden />
                <span>
                  <b className="text-[#1f5f8b]">Pourquoi ce post : </b>
                  {post.why}
                </span>
              </p>
            )}

            <Step
              number={1}
              title={
                single
                  ? story
                    ? "La story à préparer"
                    : post.format === "Reel"
                      ? "Le reel à tourner"
                      : "La photo à prendre"
                  : story
                    ? `Les ${visuals.length} écrans de la story`
                    : post.format === "Reel"
                      ? `Les ${visuals.length} plans à filmer`
                      : `Les ${visuals.length} visuels à préparer`
              }
              hint={single ? undefined : intro || PREPARE_HINTS[post.format](steps.length)}
              action={
                <button
                  type="button"
                  onClick={onIllustrate}
                  disabled={illustrating}
                  className="inline-flex h-9 items-center gap-1.5 border border-[#cfd5dd] bg-white px-3 text-sm font-semibold hover:bg-[#f5f7f9] disabled:opacity-60"
                >
                  {illustrating ? <LoaderCircle size={15} className="animate-spin" /> : illustrations.length ? <RefreshCw size={14} /> : <ImageIcon size={15} />}
                  {illustrating ? "Recherche…" : illustrations.length ? "Autres photos" : "Illustrer avec des photos"}
                </button>
              }
            >
              {illustrateError && (
                <p className="mb-3 flex gap-2 border border-[#f3c9bf] bg-[#fdf1ee] px-3 py-2.5 text-sm text-[#a82c35]">
                  <CircleAlert size={16} className="mt-0.5 shrink-0" />
                  {illustrateError}
                </p>
              )}
              <ol className="grid gap-1.5">
                {visuals.map((step, index) => (
                  <li key={index}>
                    <button
                      type="button"
                      onClick={() => setShown(index)}
                      aria-current={index === shown}
                      className={`flex w-full items-center gap-3 rounded-[6px] border p-2 text-left ${index === shown ? "border-[#238bd0] bg-[#f3f9fd]" : "border-[#e5e9ef] bg-white hover:border-[#cfd5dd]"}`}
                    >
                      <span className={`grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold ${index === shown ? "bg-[#238bd0] text-white" : "bg-[#eef1f5] text-[#536074]"}`}>{index + 1}</span>
                      {illustrations[index] && !illustrating ? (
                        <img src={illustrations[index].src} alt="" className="h-12 w-10 shrink-0 rounded-[4px] object-cover" />
                      ) : (
                        <span className="grid h-12 w-10 shrink-0 place-items-center rounded-[4px] bg-[#f2f3f5] text-[#a4acb9]">
                          <ImageIcon size={15} aria-hidden />
                        </span>
                      )}
                      <span className="text-sm text-[#172033] first-letter:uppercase">{step}</span>
                    </button>
                  </li>
                ))}
              </ol>
              {outro && (
                <p className="mt-3 flex gap-2 rounded-[6px] bg-[#fff6e9] p-3 text-sm text-[#7a4a00]">
                  <CircleAlert size={16} className="mt-0.5 shrink-0" aria-hidden />
                  {outro}
                </p>
              )}
              <p className="mt-2 text-xs text-[#7a8494]">
                Les photos d’illustration viennent d’
                <a href={withUtm("https://unsplash.com/")} target="_blank" rel="noreferrer" className="underline hover:text-[#172033]">
                  Unsplash
                </a>{" "}
                : elles donnent l’idée, à remplacer par vos photos.
              </p>
            </Step>

            <Step
              number={2}
              title={story ? "Le texte de la story" : "La légende et les hashtags"}
              hint={
                story
                  ? "Dites ce que la story doit dire : l’IA écrit le texte à mettre dessus, et l’aperçu se met à jour."
                  : "Dites ce qu’elle doit raconter : l’IA réécrit la légende dans le ton du compte, avec ses hashtags, et l’aperçu se met à jour."
              }
            >
              <CaptionWriter story={story} onWrite={onWriteCaption} />
            </Step>

            {examples.length > 0 && (
              <Step number={3} title="Inspirations sur votre compte" hint="Des posts proches qui ont bien marché. Cliquez pour les voir sur Instagram." last>
                <div className="flex flex-wrap gap-3">
                  {examples.map((example) => {
                    const Icon = FORMAT_ICONS[example.format as PostFormat] ?? Square;
                    return (
                      <a key={example.id} href={example.permalink} target="_blank" rel="noreferrer" className="group block w-24" title="Voir sur Instagram">
                        <span className="relative block aspect-[4/5] overflow-hidden rounded-[6px] bg-[#eef1f5]">
                          <img src={example.picture} alt={`${example.format} du ${example.date}`} loading="lazy" className="size-full object-cover transition-transform group-hover:scale-105" />
                          <Icon size={14} className="absolute right-1.5 top-1.5 text-white drop-shadow" aria-hidden />
                        </span>
                        <span className="mt-1.5 flex items-center justify-between text-xs text-[#536074]">
                          <span>{new Date(`${example.date}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}</span>
                          {example.views !== null && (
                            <span className="inline-flex items-center gap-1 font-semibold text-[#172033]">
                              <Eye size={12} aria-hidden />
                              {number.format(example.views)}
                            </span>
                          )}
                        </span>
                      </a>
                    );
                  })}
                </div>
              </Step>
            )}
          </div>
        </div>

        {/* Footer: validate it or not, and move to the other posts. */}
        <div className="flex flex-wrap items-center gap-2 border-t border-[#e5e9ef] px-5 py-3 sm:px-6">
          <button type="button" onClick={onPrevious} disabled={!onPrevious} className={NAV}>
            <ChevronLeft size={16} />
            <span className="hidden sm:inline">Précédent</span>
          </button>
          <button type="button" onClick={onNext} disabled={!onNext} className={NAV}>
            <span className="hidden sm:inline">Suivant</span>
            <ChevronRight size={16} />
          </button>
          <span className="ml-auto" />
          {done ? (
            <>
              <button
                type="button"
                onClick={onRemove}
                disabled={disabled}
                className="inline-flex h-10 items-center gap-2 px-3 text-sm font-semibold text-[#536074] hover:bg-[#f1f3f5] disabled:opacity-50"
              >
                <Undo2 size={15} />
                Retirer du calendrier
              </button>
              <span className="inline-flex h-10 items-center gap-2 px-2 text-sm font-semibold text-[#1f6b41]">
                <CircleCheck size={16} />
                Ajouté au calendrier
              </span>
            </>
          ) : (
            <button
              type="button"
              onClick={onToggle}
              disabled={disabled}
              aria-pressed={checked}
              className={`inline-flex h-10 items-center gap-2 px-5 text-sm font-semibold disabled:opacity-60 ${
                checked ? "bg-[#1f8a4c] text-white hover:bg-[#1a7841]" : "bg-[#172033] text-white hover:bg-[#273550]"
              }`}
            >
              <Check size={16} />
              {checked ? "Validé" : "Valider"}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

const INSTAGRAM_FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

/** A suggestion in the phone list: tick it, or open it to read everything. */
function MobileRow({ post, checked, done, disabled, onToggle, onOpen }: { post: PlanSuggestion; checked: boolean; done: boolean; disabled: boolean; onToggle: () => void; onOpen: () => void }) {
  return (
    <li className={`flex items-center gap-3 border border-l-4 p-3 ${FORMAT_COLORS[post.format].chip} ${checked || done ? "" : "opacity-60"}`}>
      {done ? (
        <CircleCheck size={18} className="shrink-0 text-[#2e9e5b]" aria-label="Ajouté au calendrier" />
      ) : (
        <input type="checkbox" checked={checked} onChange={onToggle} disabled={disabled} aria-label={`Valider « ${post.title} »`} className="size-4 shrink-0 accent-[#1f8a4c]" />
      )}
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-2 text-left">
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#536074]">
            <span className="first-letter:uppercase">{dayLabel.format(new Date(`${post.date}T12:00:00`))}</span>
            <span>{post.time.replace(":", " h ")}</span>
            <FormatBadge format={post.format} />
          </span>
          <b className="mt-1 block text-sm">{post.title}</b>
        </span>
        <ChevronRight size={18} className="shrink-0 text-[#7a8494]" aria-hidden />
      </button>
    </li>
  );
}

const WEEKDAYS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
const time = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" });

/** The weeks that contain days of the month ("YYYY-MM"), Monday first. */
function monthGrid(month: string) {
  const [year, index] = month.split("-").map(Number);
  const days = visibleDays(new Date(year, index - 1, 1), "month");
  while (days.length > 28 && days[days.length - 7].getMonth() !== index - 1) days.splice(-7);
  return days;
}

/** The suggestions on the month's grid, with the posts already planned greyed out. */
function PlanMonth({
  month,
  done,
  posts,
  existing,
  selected,
  focused,
  disabled,
  onFocus,
  onToggle,
}: {
  month: string;
  done: Set<string>;
  posts: PlanSuggestion[];
  existing: PlannedPost[];
  selected: Set<string>;
  focused: string | null;
  disabled: boolean;
  onFocus: (key: string) => void;
  onToggle: (key: string) => void;
}) {
  const days = monthGrid(month);
  const monthIndex = Number(month.slice(5)) - 1;
  const today = dayKey(new Date());
  return (
    <div className="border border-[#e5e9ef]">
      <div className="grid grid-cols-7 border-b border-[#e5e9ef] bg-[#f9fafb] text-xs font-semibold uppercase text-[#687386]">
        {WEEKDAYS.map((day) => (
          <div key={day} className="px-2 py-1.5">
            {day}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {days.map((day, index) => {
          const key = dayKey(day);
          const inMonth = day.getMonth() === monthIndex;
          const suggestions = inMonth ? posts.filter((item) => item.date === key) : [];
          // A suggestion already added is in the calendar too: shown once, as the suggestion.
          const planned = inMonth
            ? existing.filter((item) => {
                const at = toInputs(item.scheduledAt);
                return at.date === key && !suggestions.some((post) => done.has(suggestionKey(post)) && at.time === post.time && item.format === post.format);
              })
            : [];
          return (
            <div
              key={key}
              className={`min-h-[128px] border-[#e5e9ef] p-1.5 ${index % 7 ? "border-l" : ""} ${index >= 7 ? "border-t" : ""} ${inMonth ? "bg-white" : "bg-[#f9fafb]"}`}
            >
              <span
                className={`mb-1 inline-grid size-6 place-items-center rounded-full text-xs font-semibold ${key === today ? "bg-[#238bd0] text-white" : inMonth ? "text-[#172033]" : "text-[#a4acb9]"}`}
              >
                {day.getDate()}
              </span>
              {planned.map((item) => (
                <p key={item.id} title={`${item.format} déjà dans le calendrier`} className="mb-1 flex items-center gap-1 truncate bg-[#eef1f5] px-1.5 py-1 text-[11px] text-[#687386]">
                  {(() => {
                    const Icon = FORMAT_ICONS[item.format];
                    return <Icon size={12} aria-label={item.format} className="shrink-0" />;
                  })()}
                  {time.format(new Date(item.scheduledAt))} · déjà prévu
                </p>
              ))}
              <div className="grid gap-1">
                {suggestions.map((post) => (
                  <PlanChip
                    key={suggestionKey(post)}
                    post={post}
                    checked={selected.has(suggestionKey(post))}
                    done={done.has(suggestionKey(post))}
                    active={focused === suggestionKey(post)}
                    disabled={disabled}
                    onFocus={() => onFocus(suggestionKey(post))}
                    onToggle={() => onToggle(suggestionKey(post))}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>
      <p className="flex flex-wrap gap-x-4 gap-y-1 border-t border-[#e5e9ef] px-3 py-2 text-xs text-[#687386]">
        {(Object.keys(FORMAT_ICONS) as PostFormat[]).map((format) => {
          const Icon = FORMAT_ICONS[format];
          return (
            <span key={format} className="inline-flex items-center gap-1.5 font-semibold text-[#344054]">
              <span className={`size-2.5 rounded-full ${FORMAT_COLORS[format].dot}`} aria-hidden />
              <Icon size={12} aria-hidden />
              {format}
            </span>
          );
        })}
        <span>· Coché : validé. Coche verte : déjà ajouté. Pâle : pas encore validé. En gris : autres posts prévus. Cliquez sur un post pour voir son détail.</span>
      </p>
    </div>
  );
}

function PlanChip({
  post,
  checked,
  done,
  active,
  disabled,
  onFocus,
  onToggle,
}: {
  post: PlanSuggestion;
  checked: boolean;
  done: boolean;
  active: boolean;
  disabled: boolean;
  onFocus: () => void;
  onToggle: () => void;
}) {
  const Icon = FORMAT_ICONS[post.format];
  const tone = `${FORMAT_COLORS[post.format].chip} ${checked || done ? "" : "opacity-55 hover:opacity-100"}`;
  return (
    <div className={`flex gap-1.5 border-l-[3px] p-1.5 text-left ${tone} ${active ? "ring-2 ring-[#172033]" : ""}`}>
      {done ? (
        <Check size={14} aria-label="Ajouté au calendrier" className="mt-0.5 shrink-0 text-[#2e9e5b]" />
      ) : (
        <input
          type="checkbox"
          checked={checked}
          onChange={onToggle}
          disabled={disabled}
          aria-label={`Valider « ${post.title} »`}
          className="mt-0.5 size-3.5 shrink-0 accent-[#1f8a4c]"
        />
      )}
      <button type="button" onClick={onFocus} className="min-w-0 flex-1 text-left">
        <span className="flex items-center gap-1 whitespace-nowrap text-[11px] font-semibold text-[#536074]" title={post.format}>
          <Icon size={12} aria-label={post.format} className="shrink-0" />
          {post.time}
        </span>
        <span className="line-clamp-2 text-xs font-semibold leading-snug text-[#172033]">{post.title}</span>
      </button>
    </div>
  );
}
