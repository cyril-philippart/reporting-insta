/** Client-safe helpers for the plan's suggestions (no database here). */

/** How many suggestions of each kind the plan asks for. */
export type PlanCounts = {
  /** Photos and carousels (the AI chooses between them). */
  feed: number;
  reels: number;
  stories: number;
};

export const COUNT_LIMITS: Record<keyof PlanCounts, number> = { feed: 20, reels: 12, stories: 31 };
export const MAX_SUGGESTIONS = 45;

/**
 * One suggestion's key: its date, plus "#story" for a story, which may share its day with a
 * post (older plans, without stories, keep their plain dates).
 */
export function suggestionKey(post: { date: string; format: string }) {
  return post.format === "Story" ? `${post.date}#story` : post.date;
}

/** Counts from the request, bounded; null when nothing at all is asked. */
export function cleanCounts(raw: unknown): PlanCounts | null {
  const value = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const bound = (key: keyof PlanCounts) => Math.max(0, Math.min(COUNT_LIMITS[key], Math.round(Number(value[key]) || 0)));
  const counts = { feed: bound("feed"), reels: bound("reels"), stories: bound("stories") };
  const total = counts.feed + counts.reels + counts.stories;
  return total >= 1 && total <= MAX_SUGGESTIONS ? counts : null;
}
