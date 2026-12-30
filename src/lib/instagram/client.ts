import { addDays, daysInclusive, formatDate, listDays, monthToDate, previousPeriod } from "@/lib/reporting/dates";
import { readMonthlyHistory, saveMonthlyHistory, type HistoryRow } from "@/lib/history/store";
import { calculateEvolution, checkConsistency } from "@/lib/reporting/statistics";
import type { DailyView, InstagramMetric, MetricData, MonthlyMetric, ReportData, TopContent } from "@/lib/reporting/types";
import { normalizeFollowerAdds, normalizeNetFollows, normalizeTotal } from "./normalize";
import { AsyncLocalStorage } from "node:async_hooks";
import { getAccountToken } from "@/lib/accounts/store";
import { demoMonitoringSnapshot, demoReport, isDemoAccount } from "@/lib/demo/accounts";

const GRAPH_URL = "https://graph.instagram.com";
const API_VERSION = process.env.INSTAGRAM_API_VERSION ?? "v25.0";
const tokenContext = new AsyncLocalStorage<string>();

export class InstagramApiError extends Error {
  /** "permission": the token lacks a permission the call needs (Meta error 10, or 200 other than a block). */
  constructor(public readonly status = 502, message = "Instagram n’a pas pu fournir les statistiques demandées.", public readonly reason?: "permission") {
    super(message);
  }
}

type MetaErrorPayload = {
  error?: { code?: number; message?: string; type?: string };
};

function toSafeApiError(status: number, payload: MetaErrorPayload): InstagramApiError {
  const metaError = payload.error;
  if (metaError?.code === 200 && metaError.message === "API access blocked.") {
    return new InstagramApiError(403, "Meta bloque actuellement l’accès API. Vérifiez l’état de l’application, les autorisations du token et les éventuelles alertes de sécurité Meta.");
  }
  if (metaError?.code === 190 || status === 401) {
    return new InstagramApiError(401, "Le token Instagram est invalide ou expiré. Générez un nouveau token avec les autorisations Insights.");
  }
  if (metaError?.code === 10 || (metaError?.code === 200 && metaError.message !== "API access blocked.")) {
    return new InstagramApiError(403, "Ce compte n’a pas donné à l’application l’autorisation nécessaire. Reconnectez-le.", "permission");
  }
  if (status === 429) {
    return new InstagramApiError(429, "La limite de requêtes Instagram est atteinte. Réessayez dans quelques minutes.");
  }
  return new InstagramApiError(502);
}

function getToken() {
  const token = tokenContext.getStore() ?? process.env.INSTAGRAM_ACCESS_TOKEN;
  if (!token) throw new InstagramApiError(503);
  return token;
}

export async function graphRequest<T>(path: string, params: Record<string, string>, attempts = 2, method: "GET" | "POST" | "DELETE" = "GET"): Promise<T> {
  const url = new URL(path.startsWith(GRAPH_URL) ? path : `${GRAPH_URL}/${API_VERSION}${path}`);
  Object.entries({ ...params, access_token: getToken() }).forEach(([key, value]) => url.searchParams.set(key, value));
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const response = await fetch(url, { method, cache: "no-store", signal: AbortSignal.timeout(15_000) });
    if (response.ok) return response.json() as Promise<T>;
    const payload = await response.json().catch(() => ({})) as MetaErrorPayload;
    if ((response.status === 429 || response.status >= 500) && attempt + 1 < attempts) {
      await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
      continue;
    }
    throw toSafeApiError(response.status, payload);
  }
  throw new InstagramApiError();
}

const SCALAR_METRICS = ["views", "reach", "total_interactions", "profile_views", "website_clicks"] as const;
const METRIC_NAMES: InstagramMetric[] = [...SCALAR_METRICS, "follows"];
const HISTORY_START_MONTH = "2026-07";

async function getTotals(start: string, end: string) {
  const params = { period: "day", metric_type: "total_value", since: start, until: addDays(end, 1) };
  const payload = await graphRequest<Parameters<typeof normalizeTotal>[0]>("/me/insights", {
    ...params, metric: SCALAR_METRICS.join(","),
  });
  const followPayload = await graphRequest<Parameters<typeof normalizeFollowerAdds>[0]>("/me/insights", {
    ...params, metric: "follows_and_unfollows", breakdown: "follow_type",
  });
  return {
    ...Object.fromEntries(SCALAR_METRICS.map((metric) => [metric, normalizeTotal(payload, metric)])),
    follows: normalizeFollowerAdds(followPayload),
  } as Record<InstagramMetric, number | null>;
}

/**
 * Followers gained minus followers lost from `start` to `end` (inclusive), queried in windows of
 * at most 30 days. Null when Meta does not give the breakdown for one of them.
 */
async function getNetFollows(start: string, end: string): Promise<number | null> {
  const windows: Array<[string, string]> = [];
  for (let from = start; from <= end; from = addDays(from, 30)) {
    const to = addDays(from, 29);
    windows.push([from, to < end ? to : end]);
  }
  const values = await Promise.all(windows.map(([from, to]) =>
    graphRequest<Parameters<typeof normalizeNetFollows>[0]>("/me/insights", {
      period: "day", metric_type: "total_value", since: from, until: addDays(to, 1),
      metric: "follows_and_unfollows", breakdown: "follow_type",
    }).then(normalizeNetFollows)));
  return values.some((value) => value === null)
    ? null
    : values.reduce<number>((sum, value) => sum + (value ?? 0), 0);
}

/**
 * Followers at the end of the period. Meta only gives the current count, so the change since
 * the day after the period is taken off it. Falls back to the current count, dated today, when
 * Meta does not give that change.
 */
async function followersAt(end: string, current: number | null): Promise<{ count: number | null; date: string }> {
  const today = formatDate(new Date());
  if (current === null || end >= today) return { count: current, date: today };
  const net = await getNetFollows(addDays(end, 1), today).catch(() => null);
  return net === null ? { count: current, date: today } : { count: current - net, date: end };
}

async function mapLimited<T, R>(items: T[], limit: number, mapper: (item: T) => Promise<R>): Promise<R[]> {
  const output = new Array<R>(items.length);
  let cursor = 0;
  async function worker() {
    while (cursor < items.length) {
      const index = cursor++;
      output[index] = await mapper(items[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return output;
}

function monthEnd(month: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  return formatDate(new Date(Date.UTC(year, monthNumber, 0)));
}

function listMonths(startMonth: string, endDate: string) {
  const [year, month] = startMonth.split("-").map(Number);
  const cursor = new Date(Date.UTC(year, month - 1, 1));
  const endMonth = endDate.slice(0, 7);
  const months: string[] = [];
  while (formatDate(cursor).slice(0, 7) <= endMonth) {
    months.push(formatDate(cursor).slice(0, 7));
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  return months;
}

async function getMonthlyHistory(accountId: string): Promise<Record<InstagramMetric, MonthlyMetric[]>> {
  const today = formatDate(new Date());
  const cached = readMonthlyHistory(accountId);
  // Only finished months fetched in full from Meta are final. Months cached while in progress
  // ("partial") or extrapolated under the former 90-day limit ("estimated") are refetched.
  const completeCachedMonths = new Set(Array.from(new Set(cached.map((row) => row.month))).filter((month) => {
    const rows = cached.filter((row) => row.month === month);
    return rows.length === METRIC_NAMES.length && rows.every((row) => row.status === "meta");
  }));
  const windows = listMonths(HISTORY_START_MONTH, today).flatMap((month) => {
    const start = `${month}-01`;
    const end = monthEnd(month);
    const current = month === today.slice(0, 7);
    if (!current && completeCachedMonths.has(month)) return [];
    const queryEnd = end > today ? today : end;
    const coveredDays = daysInclusive(start, queryEnd);
    const totalDays = daysInclusive(start, end);
    const status = queryEnd < end ? "partial" as const : "meta" as const;
    return [{ month, queryStart: start, queryEnd, coveredDays, totalDays, status }];
  });

  const fetched = await mapLimited(windows, 2, async (window): Promise<HistoryRow[]> => {
    const totals = await getTotals(window.queryStart, window.queryEnd);
    return METRIC_NAMES.map((metric) => ({
      metric,
      month: window.month,
      value: totals[metric],
      status: window.status,
      coveredDays: window.coveredDays,
      totalDays: window.totalDays,
    }));
  });
  if (fetched.length) saveMonthlyHistory(accountId, fetched.flat());
  const rows = readMonthlyHistory(accountId);
  return Object.fromEntries(METRIC_NAMES.map((metric) => [metric, rows.filter((row) => row.metric === metric).map(({ month, value, status, coveredDays, totalDays }) => ({ month, value, status, coveredDays, totalDays }))])) as Record<InstagramMetric, MonthlyMetric[]>;
}

type MediaItem = {
  id: string;
  caption?: string;
  media_type: "IMAGE" | "VIDEO" | "CAROUSEL_ALBUM";
  media_product_type?: "FEED" | "REELS" | "STORY";
  media_url?: string;
  thumbnail_url?: string;
  permalink: string;
  timestamp: string;
};

async function listMediaForPeriod(start: string, end: string): Promise<MediaItem[]> {
  const fields = "id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp";
  const collected: MediaItem[] = [];
  let after: string | undefined;
  for (let page = 0; page < 10; page += 1) {
    const response = await graphRequest<{ data?: MediaItem[]; paging?: { cursors?: { after?: string } } }>("/me/media", {
      fields, limit: "25", ...(after ? { after } : {}),
    });
    const items = response.data ?? [];
    collected.push(...items.filter((item) => item.media_product_type !== "STORY" && item.timestamp.slice(0, 10) >= start && item.timestamp.slice(0, 10) <= end));
    const oldest = items.at(-1)?.timestamp.slice(0, 10);
    after = response.paging?.cursors?.after;
    if (!after || !items.length || (oldest && oldest < start)) break;
  }
  return collected;
}

const MEDIA_METRICS = ["views", "reach", "total_interactions", "likes", "comments", "saved", "shares"];

/** Every listed post with its lifetime insights (views, reach, interactions and their detail). */
async function enrichMedia(media: MediaItem[]): Promise<TopContent[]> {
  return mapLimited(media, 3, async (item): Promise<TopContent> => {
    let insights: Record<string, number | null> = Object.fromEntries(MEDIA_METRICS.map((name) => [name, null]));
    try {
      const payload = await graphRequest<{ data?: Array<{ name?: string; values?: Array<{ value?: unknown }> }> }>(`/${item.id}/insights`, { metric: MEDIA_METRICS.join(",") });
      insights = Object.fromEntries(MEDIA_METRICS.map((name) => {
        const value = payload.data?.find((entry) => entry.name === name)?.values?.[0]?.value;
        return [name, typeof value === "number" && Number.isFinite(value) ? value : null];
      }));
    } catch (error) {
      if (error instanceof InstagramApiError && error.status === 429) throw error;
    }
    const type = item.media_product_type === "REELS" ? "Reel" : item.media_type === "CAROUSEL_ALBUM" ? "Carrousel" : "Publication";
    return { id: item.id, caption: item.caption ?? null, type, publishedAt: item.timestamp, imageUrl: item.thumbnail_url ?? item.media_url ?? null, permalink: item.permalink, views: insights.views, reach: insights.reach, interactions: insights.total_interactions, likes: insights.likes, comments: insights.comments, saves: insights.saved, shares: insights.shares };
  });
}

function topContent(enriched: TopContent[]): TopContent[] {
  return enriched.filter((item) => item.views !== null).sort((a, b) => (b.views ?? -1) - (a.views ?? -1)).slice(0, 3);
}

async function buildInstagramReport(start: string, end: string): Promise<ReportData> {
  const previous = previousPeriod(start, end);
  // One listing covers both periods: posts of the period feed the top content, and the
  // posts of both periods feed the per-post engagement rate.
  const [account, totals, previousTotals, media] = await Promise.all([
    graphRequest<{ id: string; username: string; followers_count?: number }>("/me", { fields: "id,username,followers_count" }).then((account) => ({ ...account, followersCount: typeof account.followers_count === "number" ? account.followers_count : null })),
    getTotals(start, end),
    getTotals(previous.start, previous.end),
    listMediaForPeriod(previous.start, end),
  ]);
  const enriched = await enrichMedia(media);
  const current = enriched.filter((item) => item.publishedAt.slice(0, 10) >= start);
  const previousPosts = enriched.filter((item) => item.publishedAt.slice(0, 10) < start);
  // Per-post engagement only counts posts whose interactions Meta returned.
  const stats = (items: TopContent[]) => {
    const measured = items.filter((item) => item.interactions !== null);
    return { posts: measured.length, interactions: measured.reduce((sum, item) => sum + (item.interactions ?? 0), 0) };
  };
  const postStats = { current: stats(current), previous: stats(previousPosts) };
  const [dailyTotals, storedHistory, followers] = await Promise.all([
    mapLimited(listDays(start, end), 3, async (date) => ({ date, totals: await getTotals(date, date) })),
    getMonthlyHistory(account.id),
    followersAt(end, account.followersCount),
  ]);
  const history = Object.fromEntries(METRIC_NAMES.map((metric) => [
    metric,
    storedHistory[metric].filter((point) => point.month <= end.slice(0, 7)),
  ])) as Record<InstagramMetric, MonthlyMetric[]>;
  const metrics = Object.fromEntries(METRIC_NAMES.map((metric) => {
    const daily: DailyView[] = dailyTotals.map(({ date, totals: values }) => ({ date, value: values[metric] }));
    const data: MetricData = {
      metric,
      total: totals[metric],
      previousTotal: previousTotals[metric],
      evolution: calculateEvolution(totals[metric], previousTotals[metric]),
      daily,
      consistency: metric === "reach"
        ? { status: "unavailable", dailySum: null }
        : checkConsistency(daily, totals[metric]),
    };
    return [metric, data];
  })) as Record<InstagramMetric, MetricData>;
  return {
    account: { id: account.id, username: account.username, followersCount: followers.count, followersDate: followers.date },
    period: { start, end },
    previousPeriod: previous,
    metrics,
    history,
    topContent: topContent(current),
    postStats,
  };
}

/**
 * What the alerts look at: the latest posts with their insights, and views and reach of the
 * last 7 full days against the 7 days before.
 */
async function buildMonitoringSnapshot(now: Date) {
  const today = formatDate(now);
  const month = monthToDate(now.toLocaleDateString("en-CA", { timeZone: "Europe/Paris" }));
  const fields = "id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp";
  const [account, current, previous, monthCurrent, monthPrevious, media] = await Promise.all([
    graphRequest<{ followers_count?: number }>("/me", { fields: "followers_count" }),
    getTotals(addDays(today, -7), addDays(today, -1)),
    getTotals(addDays(today, -14), addDays(today, -8)),
    getTotals(month.start, month.end),
    getTotals(month.previousStart, month.previousEnd),
    graphRequest<{ data?: MediaItem[] }>("/me/media", { fields, limit: "30" }),
  ]);
  const compared = (metric: InstagramMetric) => ({ current: monthCurrent[metric], previous: monthPrevious[metric] });
  const posts = await enrichMedia((media.data ?? []).filter((item) => item.media_product_type !== "STORY"));
  return {
    followersCount: typeof account.followers_count === "number" ? account.followers_count : null,
    posts,
    views: { current: current.views, previous: previous.views },
    reach: { current: current.reach, previous: previous.reach },
    month: {
      ...month,
      views: compared("views"),
      reach: compared("reach"),
      interactions: compared("total_interactions"),
      follows: compared("follows"),
    },
  };
}

export async function getMonitoringSnapshot(accountId: string, now = new Date()) {
  const token = getAccountToken(accountId);
  if (!token) throw new InstagramApiError(404, "Compte Instagram introuvable.");
  if (isDemoAccount(accountId)) return demoMonitoringSnapshot(accountId);
  return tokenContext.run(token, () => buildMonitoringSnapshot(now));
}

/**
 * The account's latest feed posts and reels (stories excluded) with their lifetime insights and
 * captions: what the editorial plan learns from. Up to `limit` posts, newest first.
 */
export async function getPostHistory(accountId: string, limit = 50): Promise<{ followersCount: number | null; posts: TopContent[] }> {
  const token = getAccountToken(accountId);
  if (!token) throw new InstagramApiError(404, "Compte Instagram introuvable.");
  if (isDemoAccount(accountId)) {
    const snapshot = demoMonitoringSnapshot(accountId);
    return { followersCount: snapshot.followersCount, posts: snapshot.posts.slice(0, limit) };
  }
  return tokenContext.run(token, async () => {
    const fields = "id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp";
    const [account, media] = await Promise.all([
      graphRequest<{ followers_count?: number }>("/me", { fields: "followers_count" }),
      graphRequest<{ data?: MediaItem[] }>("/me/media", { fields, limit: String(Math.min(limit + 10, 100)) }),
    ]);
    const items = (media.data ?? []).filter((item) => item.media_product_type !== "STORY").slice(0, limit);
    return { followersCount: typeof account.followers_count === "number" ? account.followers_count : null, posts: await enrichMedia(items) };
  });
}

/** The account's current profile picture URL (it expires), or null when it has none. */
export async function getProfilePicture(accountId: string): Promise<string | null> {
  const token = getAccountToken(accountId);
  if (!token) throw new InstagramApiError(404, "Compte Instagram introuvable.");
  if (isDemoAccount(accountId)) return null;
  const profile = await tokenContext.run(token, () => graphRequest<{ profile_picture_url?: string }>("/me", { fields: "profile_picture_url" }));
  return profile.profile_picture_url ?? null;
}

/**
 * A fresh picture URL for one of the account's posts (the cover for a reel or a carousel).
 * Instagram's picture URLs expire, so a stored one cannot be reused weeks later.
 */
export async function getMediaPicture(accountId: string, mediaId: string): Promise<string | null> {
  const token = getAccountToken(accountId);
  if (!token) throw new InstagramApiError(404, "Compte Instagram introuvable.");
  if (isDemoAccount(accountId)) return demoMonitoringSnapshot(accountId).posts.find((post) => post.id === mediaId)?.imageUrl ?? null;
  const media = await tokenContext.run(token, () => graphRequest<{ media_url?: string; thumbnail_url?: string }>(`/${encodeURIComponent(mediaId)}`, { fields: "media_url,thumbnail_url" }));
  return media.thumbnail_url ?? media.media_url ?? null;
}

/** Runs `task` with the account's token for every graphRequest inside it. */
export function withAccountToken<T>(accountId: string, task: () => Promise<T>): Promise<T> {
  const token = getAccountToken(accountId);
  if (!token) throw new InstagramApiError(404, "Compte Instagram introuvable.");
  return tokenContext.run(token, task);
}

export async function verifyInstagramToken(token: string) {
  return tokenContext.run(token, () => graphRequest<{id:string;username:string}>("/me", { fields:"id,username" }));
}
export async function getInstagramReport(start: string, end: string, accountId?: string): Promise<ReportData> {
  const token = accountId ? getAccountToken(accountId) : process.env.INSTAGRAM_ACCESS_TOKEN;
  if (!token) throw new InstagramApiError(404, "Compte Instagram introuvable.");
  if (accountId && isDemoAccount(accountId)) return demoReport(accountId, start, end);
  return tokenContext.run(token, () => buildInstagramReport(start,end));
}
