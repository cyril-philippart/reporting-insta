import type { TopContent } from "../reporting/types";

/**
 * What worked on an account, computed from its latest posts: by format, weekday, time of day,
 * caption length and number of hashtags, plus its best and weakest posts. The figures are
 * computed here, not by the AI, which only interprets them.
 */
export type Group = { label: string; posts: number; views: number | null; interactions: number | null; engagement: number | null };

export type PerformanceSummary = {
  posts: number;
  since: string | null;
  postsPerWeek: number;
  followers: number | null;
  byFormat: Group[];
  byWeekday: Group[];
  byTime: Group[];
  byCaptionLength: Group[];
  byHashtags: Group[];
  best: PostSummary[];
  weakest: PostSummary[];
};

export type PostSummary = {
  date: string;
  weekday: string;
  hour: number;
  format: TopContent["type"];
  views: number | null;
  interactions: number | null;
  saves: number | null;
  shares: number | null;
  caption: string;
};

const WEEKDAYS = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
const TIME_BANDS: Array<[string, number, number]> = [
  ["matin (6 h – 11 h)", 6, 11],
  ["midi (11 h – 14 h)", 11, 14],
  ["après-midi (14 h – 18 h)", 14, 18],
  ["soirée (18 h – 22 h)", 18, 22],
  ["nuit (22 h – 6 h)", 22, 30],
];

/** Weekday (0 = Monday) and hour in Paris, where the agency's clients are. */
export function parisTime(iso: string) {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", weekday: "short", hour: "numeric", hourCycle: "h23" }).formatToParts(new Date(iso));
  const weekday = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(parts.find((part) => part.type === "weekday")?.value ?? "");
  const hour = Number(parts.find((part) => part.type === "hour")?.value ?? 0);
  return { weekday, hour };
}

function hashtagCount(caption: string | null) {
  return (caption ?? "").match(/#[\p{L}\p{N}_]+/gu)?.length ?? 0;
}

function average(values: Array<number | null | undefined>) {
  const known = values.filter((value): value is number => typeof value === "number");
  return known.length ? Math.round(known.reduce((sum, value) => sum + value, 0) / known.length) : null;
}

function group(label: string, posts: TopContent[]): Group {
  // Engagement: interactions per 100 views, comparable between small and large posts.
  const rates = posts.map((post) => (post.views && post.interactions !== null ? (post.interactions / post.views) * 100 : null));
  const engagement = average(rates.map((rate) => (rate === null ? null : rate * 10)));
  return {
    label,
    posts: posts.length,
    views: average(posts.map((post) => post.views)),
    interactions: average(posts.map((post) => post.interactions)),
    engagement: engagement === null ? null : engagement / 10,
  };
}

function groups<K extends string>(posts: TopContent[], keyOf: (post: TopContent) => K | null, order: K[]): Group[] {
  return order
    .map((key) => group(key, posts.filter((post) => keyOf(post) === key)))
    .filter((item) => item.posts > 0);
}

function summary(post: TopContent): PostSummary {
  const { weekday, hour } = parisTime(post.publishedAt);
  return {
    date: post.publishedAt.slice(0, 10),
    weekday: WEEKDAYS[weekday],
    hour,
    format: post.type,
    views: post.views,
    interactions: post.interactions,
    saves: post.saves ?? null,
    shares: post.shares ?? null,
    caption: (post.caption ?? "").replace(/\s+/g, " ").trim().slice(0, 280),
  };
}

export function summarizePerformance(posts: TopContent[], followers: number | null): PerformanceSummary {
  const measured = posts.filter((post) => post.views !== null);
  const dates = posts.map((post) => post.publishedAt).sort();
  const since = dates[0] ?? null;
  const weeks = since ? Math.max(1, (Date.now() - Date.parse(since)) / (7 * 86_400_000)) : 1;
  const captionLength = (post: TopContent) => {
    const length = (post.caption ?? "").replace(/#[\p{L}\p{N}_]+/gu, "").trim().length;
    return length < 100 ? "courte (moins de 100 caractères)" : length <= 300 ? "moyenne (100 à 300)" : "longue (plus de 300)";
  };
  const hashtags = (post: TopContent) => {
    const count = hashtagCount(post.caption);
    return count === 0 ? "aucun hashtag" : count <= 5 ? "1 à 5 hashtags" : count <= 15 ? "6 à 15 hashtags" : "plus de 15 hashtags";
  };
  const ranked = [...measured].sort((a, b) => (b.views ?? 0) - (a.views ?? 0));
  const shown = Math.min(5, Math.floor(ranked.length / 2));
  return {
    posts: posts.length,
    since: since?.slice(0, 10) ?? null,
    postsPerWeek: Math.round((posts.length / weeks) * 10) / 10,
    followers,
    byFormat: groups(measured, (post) => post.type, ["Reel", "Carrousel", "Publication"]),
    byWeekday: groups(measured, (post) => WEEKDAYS[parisTime(post.publishedAt).weekday] ?? null, WEEKDAYS),
    byTime: groups(
      measured,
      (post) => {
        const hour = parisTime(post.publishedAt).hour;
        return TIME_BANDS.find(([, from, to]) => (hour >= from && hour < to) || hour + 24 < to && hour + 24 >= from)?.[0] ?? null;
      },
      TIME_BANDS.map(([label]) => label),
    ),
    byCaptionLength: groups(measured, captionLength, ["courte (moins de 100 caractères)", "moyenne (100 à 300)", "longue (plus de 300)"]),
    byHashtags: groups(measured, hashtags, ["aucun hashtag", "1 à 5 hashtags", "6 à 15 hashtags", "plus de 15 hashtags"]),
    // Five each, or each half when there are few posts, so no post is in both lists.
    best: ranked.slice(0, shown).map(summary),
    weakest: shown ? ranked.slice(-shown).reverse().map(summary) : [],
  };
}
