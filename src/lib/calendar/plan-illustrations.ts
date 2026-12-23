import type { SavedPlan } from "./plans";

/**
 * An Unsplash photo illustrating one visual. Unsplash asks to show its pictures from its own
 * servers (`src`) and to credit the photographer.
 */
export type PlanIllustration = { photoId: string; src: string; photographer: string; photographerUrl: string; url: string };

/** The photos of one suggestion (entries in an older shape are ignored). */
export function illustrationsOf(plan: Pick<SavedPlan, "illustrations"> | null, date: string): PlanIllustration[] {
  const items = (plan?.illustrations?.[date] ?? []) as unknown[];
  return items.filter((item): item is PlanIllustration => typeof item === "object" && item !== null && typeof (item as PlanIllustration).src === "string");
}

/** Unsplash wants its links to say where the visit comes from. */
export function withUtm(url: string) {
  return `${url}${url.includes("?") ? "&" : "?"}utm_source=cynes_reporting&utm_medium=referral`;
}
