import { NextResponse } from "next/server";
import { listAccounts } from "@/lib/accounts/store";
import { bestCaptions } from "@/lib/ai/caption";
import { generateEditorialPlan, type LibraryPost } from "@/lib/ai/editorial-plan";
import { parseProvider, pickModel } from "@/lib/ai/provider";
import { requireAdmin } from "@/lib/auth/access";
import { summarizePerformance } from "@/lib/calendar/performance";
import { cleanCounts, MAX_SUGGESTIONS, suggestionKey } from "@/lib/calendar/plan-keys";
import { getSavedPlan, replacePlan, updatePlanChoices, type SavedPlan } from "@/lib/calendar/plans";
import { listPlannedPosts } from "@/lib/calendar/store";
import { getPostHistory, InstagramApiError } from "@/lib/instagram/client";

const parisDay = (date: Date) => date.toLocaleDateString("en-CA", { timeZone: "Europe/Paris" });

/**
 * POST { accountId, month: "2027-01", counts: { feed, reels, stories }, context, provider: "openai" | "claude", model } — reads the account's latest posts,
 * summarizes what worked, then asks the AI for the month's plan. The plan is kept (one per
 * account, the new one replaces the last) so the agency can come back to it; the suggestions
 * it picks are added to the calendar by the browser, as drafts.
 */
export async function POST(request: Request) {
  const access = await requireAdmin();
  if (access.response) return access.response;
  const body = (await request.json().catch(() => ({}))) as { accountId?: string; month?: string; counts?: unknown; context?: string; provider?: string; model?: string };
  const account = listAccounts().find((item) => item.id === body.accountId);
  if (!account) return NextResponse.json({ error: "Compte introuvable." }, { status: 404 });
  const month = String(body.month ?? "");
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return NextResponse.json({ error: "Mois invalide." }, { status: 400 });
  const counts = cleanCounts(body.counts);
  if (!counts) return NextResponse.json({ error: `Demandez entre 1 et ${MAX_SUGGESTIONS} posts, reels et stories au total.` }, { status: 400 });
  const count = counts.feed + counts.reels + counts.stories;
  const today = parisDay(new Date());
  if (month < today.slice(0, 7)) return NextResponse.json({ error: "Ce mois est déjà passé : choisissez un mois à venir." }, { status: 400 });

  const provider = parseProvider(body.provider);
  const model = pickModel(provider, body.model);
  try {
    const history = await getPostHistory(account.id, 50);
    const summary = summarizePerformance(history.posts, history.followersCount);
    // A day either side covers the time difference with Paris; then keep the month's posts only.
    const [year, index] = month.split("-").map(Number);
    const planned = listPlannedPosts(new Date(Date.UTC(year, index - 1, 0)).toISOString(), new Date(Date.UTC(year, index, 2)).toISOString(), account.id)
      .map((post) => ({ date: parisDay(new Date(post.scheduledAt)), format: post.format }))
      .filter((post) => post.date.startsWith(month));
    const context = String(body.context ?? "").trim().slice(0, 1500);
    // The latest posts, numbered, so the AI can point at them as visual examples.
    const library: LibraryPost[] = history.posts.map((post, index) => ({
      ref: `P${index + 1}`,
      date: post.publishedAt.slice(0, 10),
      format: post.type,
      views: post.views,
      interactions: post.interactions,
      caption: (post.caption ?? "").replace(/\s+/g, " ").trim().slice(0, 200),
    }));
    // The best captions in full, line breaks kept: the account's voice, for the AI to follow.
    const styleExamples = bestCaptions(history.posts);
    const refs = Object.fromEntries(history.posts.map((post, index) => [`P${index + 1}`, post.id]));
    const plan = await generateEditorialPlan({
      username: account.username,
      month,
      counts,
      context,
      summary,
      planned,
      from: today,
      library,
      styleExamples,
      provider,
      model,
    }, refs);
    const used = new Set(plan.posts.flatMap((post) => post.examples ?? []));
    const saved: SavedPlan = {
      accountId: account.id,
      month,
      count,
      counts,
      context,
      provider,
      model,
      summary,
      plan,
      references: history.posts
        .filter((post) => used.has(post.id))
        .map((post) => ({ id: post.id, format: post.type, date: post.publishedAt.slice(0, 10), views: post.views, permalink: post.permalink })),
      selected: plan.posts.map(suggestionKey),
      added: [],
      createdAt: new Date().toISOString(),
    };
    replacePlan(saved);
    return NextResponse.json(saved);
  } catch (error) {
    const message = error instanceof InstagramApiError ? `Instagram : ${error.message}` : error instanceof Error ? error.message : "Le planning n’a pas pu être généré.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

/** GET ?accountId=… — the last plan proposed for the account, or null. */
export async function GET(request: Request) {
  const access = await requireAdmin();
  if (access.response) return access.response;
  const accountId = new URL(request.url).searchParams.get("accountId") ?? "";
  return NextResponse.json(getSavedPlan(accountId));
}

/** PATCH { accountId, selected: dates, added: dates, addedPosts: { date: post id } } — remembers the ticks and what was added. */
export async function PATCH(request: Request) {
  const access = await requireAdmin();
  if (access.response) return access.response;
  const body = (await request.json().catch(() => ({}))) as { accountId?: string; selected?: unknown; added?: unknown; addedPosts?: unknown };
  const dates = (value: unknown) => (Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []);
  const links =
    body.addedPosts && typeof body.addedPosts === "object" && !Array.isArray(body.addedPosts)
      ? Object.fromEntries(Object.entries(body.addedPosts).filter((entry): entry is [string, string] => typeof entry[1] === "string"))
      : {};
  const plan = updatePlanChoices(String(body.accountId ?? ""), dates(body.selected), dates(body.added), links);
  if (!plan) return NextResponse.json({ error: "Aucun planning enregistré pour ce compte." }, { status: 404 });
  return NextResponse.json(plan);
}
