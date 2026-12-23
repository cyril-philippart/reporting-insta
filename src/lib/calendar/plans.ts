import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { EditorialPlan } from "../ai/editorial-plan";
import type { PerformanceSummary } from "./performance";
import { suggestionKey, type PlanCounts } from "./plan-keys";
import { illustrationsOf, type PlanIllustration } from "./plan-illustrations";
import { deletePlannedPost, getPlannedPost, listPlannedPosts } from "./store";
import type { PlannedPost } from "./types";
import type { AiProvider } from "../ai/provider";

export { illustrationsOf, type PlanIllustration };

/** A past post of the account shown as a visual example (its picture is fetched fresh). */
export type PlanReference = { id: string; format: string; date: string; views: number | null; permalink: string };

/**
 * The last plan proposed by the AI for each account, kept so that closing the window loses
 * nothing: the agency comes back to it, ticks other suggestions, adds them later. A new plan
 * replaces the previous one.
 */
export type SavedPlan = {
  accountId: string;
  month: string;
  /** Total of the suggestions asked. */
  count: number;
  /** By kind (absent from older plans, which asked for posts only). */
  counts?: PlanCounts;
  context: string;
  /** The AI that wrote the plan (absent from older plans: ChatGPT). */
  provider?: AiProvider;
  /** The model it used. */
  model?: string;
  summary: PerformanceSummary;
  plan: EditorialPlan;
  /** The posts the suggestions point at as examples (absent from older plans). */
  references?: PlanReference[];
  /** Unsplash photos of each suggestion's visuals, by post date (in step order). */
  illustrations?: Record<string, PlanIllustration[]>;
  /** Dates of the suggestions ticked. */
  selected: string[];
  /** Dates of the suggestions already added to the calendar. */
  added: string[];
  /** The calendar post made from each suggestion added (absent from older additions). */
  addedPosts?: Record<string, string>;
  createdAt: string;
};

let database: DatabaseSync | null = null;

function db() {
  if (database) return database;
  const directory = join(process.cwd(), "data");
  mkdirSync(directory, { recursive: true });
  database = new DatabaseSync(join(directory, "cynes-reporting.sqlite"));
  database.exec(`CREATE TABLE IF NOT EXISTS editorial_plans (
    account_id TEXT PRIMARY KEY, data TEXT NOT NULL, created_at TEXT NOT NULL
  )`);
  return database;
}

export function getSavedPlan(accountId: string): SavedPlan | null {
  const row = db().prepare("SELECT data FROM editorial_plans WHERE account_id = ?").get(accountId) as { data: string } | undefined;
  if (!row) return null;
  try {
    return JSON.parse(row.data) as SavedPlan;
  } catch {
    return null;
  }
}

/** Records the photos of one suggestion, replacing the previous ones. */
export function setIllustrations(accountId: string, key: string, pictures: PlanIllustration[]) {
  const plan = getSavedPlan(accountId);
  if (!plan) return null;
  plan.illustrations = { ...plan.illustrations, [key]: pictures };
  savePlan(plan);
  return plan;
}

/** Replaces one suggestion's caption and hashtags (rewritten on request). */
export function setCaption(accountId: string, key: string, caption: string, hashtags: string) {
  const plan = getSavedPlan(accountId);
  const post = plan?.plan.posts.find((item) => suggestionKey(item) === key);
  if (!plan || !post) return null;
  post.caption = caption;
  post.hashtags = hashtags;
  savePlan(plan);
  return post;
}

/** A new plan replaces the account's last one (photos included). */
export function replacePlan(plan: SavedPlan) {
  savePlan(plan);
}

export function savePlan(plan: SavedPlan) {
  db()
    .prepare("INSERT INTO editorial_plans (account_id, data, created_at) VALUES (?, ?, ?) ON CONFLICT(account_id) DO UPDATE SET data = excluded.data, created_at = excluded.created_at")
    .run(plan.accountId, JSON.stringify(plan), plan.createdAt);
}

/** Ticks and additions only: dates that are not suggestions of the plan are ignored. */
export function updatePlanChoices(accountId: string, selected: string[], added: string[], addedPosts: Record<string, string> = {}) {
  const plan = getSavedPlan(accountId);
  if (!plan) return null;
  const dates = new Set(plan.plan.posts.map(suggestionKey));
  plan.selected = [...new Set(selected)].filter((date) => dates.has(date));
  plan.added = [...new Set([...plan.added, ...added])].filter((date) => dates.has(date));
  const links = Object.entries(addedPosts).filter(([key, id]) => dates.has(key) && typeof id === "string" && id);
  if (links.length) plan.addedPosts = { ...plan.addedPosts, ...Object.fromEntries(links) };
  savePlan(plan);
  return plan;
}

export function deleteAccountPlans(accountId: string) {
  db().prepare("DELETE FROM editorial_plans WHERE account_id = ?").run(accountId);
}

const parisDay = (instant: string) => new Date(instant).toLocaleDateString("en-CA", { timeZone: "Europe/Paris" });

/**
 * Takes suggestions added to the calendar back out (all of them, or the keys given): their
 * calendar posts are deleted and they are ticked again, ready to be added later. Posts already
 * published stay. Posts are found by the id kept when added, else (older additions) by day,
 * format and title, the first line of their notes.
 */
export function undoPlanAdditions(accountId: string, keys?: string[]) {
  const plan = getSavedPlan(accountId);
  if (!plan) return null;
  const wanted = new Set(keys?.length ? keys.filter((key) => plan.added.includes(key)) : plan.added);
  const [year, month] = plan.month.split("-").map(Number);
  const day = 86_400_000;
  const candidates = listPlannedPosts(new Date(Date.UTC(year, month - 1, 1) - 2 * day).toISOString(), new Date(Date.UTC(year, month, 1) + 2 * day).toISOString(), accountId);
  const used = new Set<string>();
  const kept: string[] = [];
  let removed = 0;
  for (const suggestion of plan.plan.posts) {
    const key = suggestionKey(suggestion);
    if (!wanted.has(key)) continue;
    const id = plan.addedPosts?.[key];
    const linked: PlannedPost | null = id ? (candidates.find((post) => post.id === id) ?? getPlannedPost(id)) : null;
    const post =
      linked ??
      candidates.find(
        (item) =>
          !used.has(item.id) &&
          item.format === suggestion.format &&
          parisDay(item.scheduledAt) === suggestion.date &&
          item.notes.split("\n")[0].trim() === suggestion.title.trim(),
      ) ??
      null;
    if (post?.status === "published") {
      kept.push(key);
      continue;
    }
    if (post) {
      used.add(post.id);
      deletePlannedPost(post.id);
      removed += 1;
    }
  }
  const back = [...wanted].filter((key) => !kept.includes(key));
  plan.added = plan.added.filter((key) => !back.includes(key));
  plan.selected = [...new Set([...plan.selected, ...back])];
  if (plan.addedPosts) for (const key of back) delete plan.addedPosts[key];
  savePlan(plan);
  return { plan, removed, kept: kept.length };
}

/** Deletes the plan, after taking its suggestions back out of the calendar (published posts stay). */
export function resetPlan(accountId: string) {
  const undone = undoPlanAdditions(accountId);
  deleteAccountPlans(accountId);
  return undone ? { removed: undone.removed, kept: undone.kept } : { removed: 0, kept: 0 };
}
