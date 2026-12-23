import type { DailyView } from "./types";

export function calculateEvolution(current: number | null, previous: number | null): number | null {
  if (current === null || previous === null || previous === 0) return null;
  return ((current - previous) / previous) * 100;
}

export function checkConsistency(daily: DailyView[], total: number | null) {
  if (total === null || daily.some((item) => item.value === null)) {
    return { status: "unavailable" as const, dailySum: null };
  }
  const dailySum = daily.reduce((sum, item) => sum + (item.value ?? 0), 0);
  return { status: dailySum === total ? "consistent" as const : "mismatch" as const, dailySum };
}

export function prorateMonthlyValue(value: number | null, coveredDays: number, totalDays: number): number | null {
  if (value === null || coveredDays <= 0 || totalDays < coveredDays) return null;
  return Math.round((value / coveredDays) * totalDays);
}

type PostStats = { posts: number; interactions: number };

/** Engagement rate per post, in percent: (interactions ÷ posts ÷ followers) × 100. */
export function engagementRate(stats: PostStats | undefined, followers: number | null | undefined): number | null {
  if (!stats || stats.posts <= 0) return null;
  if (typeof followers !== "number" || !Number.isFinite(followers) || followers <= 0) return null;
  return (stats.interactions / stats.posts / followers) * 100;
}

/**
 * Engagement rate of the posts published during the period and during the previous one.
 * Meta only returns today's follower count, so both periods share that denominator; the
 * comparison is therefore a difference in percentage points.
 */
export function getEngagement(report: {
  account?: { followersCount: number | null };
  postStats?: Record<"current" | "previous", PostStats>;
}) {
  const followers = report.account?.followersCount;
  const rate = engagementRate(report.postStats?.current, followers);
  const previousRate = engagementRate(report.postStats?.previous, followers);
  return {
    rate,
    previousRate,
    delta: rate === null || previousRate === null ? null : rate - previousRate,
    posts: report.postStats?.current.posts ?? null,
  };
}

export const ENGAGEMENT_DESCRIPTION =
  "Le nombre moyen d’interactions par post publié pendant la période, rapporté au nombre total de followers : (Interactions de ces posts ÷ Nombre de posts ÷ Followers au total) × 100. Sont comptés les publications, carrousels et Reels publiés par votre compte (hors stories et hors contenus d’autres comptes en collaboration avec vous), avec toutes leurs interactions depuis leur publication. Le nombre de followers retenu est celui de la fin de la période ; la comparaison avec la période précédente utilise ce même nombre et s’exprime en points.";

const percentFormatter = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const formatPercent = (value: number) => `${percentFormatter.format(value)} %`;
export const formatPoints = (value: number) => `${value >= 0 ? "+" : "−"}${percentFormatter.format(Math.abs(value))} pt`;
