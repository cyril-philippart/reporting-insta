import { addDays, formatDate, listDays, monthToDate, previousPeriod } from "../reporting/dates";
import { calculateEvolution, checkConsistency } from "../reporting/statistics";
import {
  METRIC_ORDER,
  type DailyView,
  type InstagramMetric,
  type MetricData,
  type MonthlyMetric,
  type ReportData,
  type TopContent,
} from "../reporting/types";

/**
 * Demonstration accounts, for trying the interface locally with several clients. Their ids start
 * with "demo_": every Instagram read for them returns generated figures, and no e-mail is ever
 * sent for them. They can only be created outside production (see app/api/demo).
 */
export const DEMO_PREFIX = "demo_";

export function isDemoAccount(id: string | null | undefined) {
  return Boolean(id?.startsWith(DEMO_PREFIX));
}

type Scenario = "top" | "inactive" | "flop";

type DemoProfile = {
  id: string;
  username: string;
  email: string;
  followers: number;
  /** Usual daily views of the account. */
  dailyViews: number;
  /** What its alerts will show: a post that took off, a silent account, a post that fell flat. */
  scenario: Scenario;
  /** Announced token expiry, in days: raises the "token bientôt expiré" alert. */
  tokenExpiresInDays?: number;
  palette: [string, string];
};

export const DEMO_PROFILES: DemoProfile[] = [
  {
    id: "demo_boulangerie",
    username: "demo.boulangerie",
    email: "contact@boulangerie.example",
    followers: 4820,
    dailyViews: 950,
    scenario: "top",
    palette: ["#f4a259", "#bc4b51"],
  },
  {
    id: "demo_salledesport",
    username: "demo.salledesport",
    email: "contact@salledesport.example",
    followers: 12650,
    dailyViews: 2600,
    scenario: "inactive",
    palette: ["#3d5a80", "#98c1d9"],
  },
  {
    id: "demo_restaurant",
    username: "demo.restaurant",
    email: "contact@restaurant.example",
    followers: 2310,
    dailyViews: 480,
    scenario: "flop",
    tokenExpiresInDays: 4,
    palette: ["#5b8e7d", "#f4e285"],
  },
];

export function demoProfile(id: string) {
  return DEMO_PROFILES.find((profile) => profile.id === id) ?? null;
}

const DAY_MS = 86_400_000;
const HISTORY_START_MONTH = "2026-07";

/** Same inputs, same figures: the demo stays stable from one page to the next. */
function random(seed: string) {
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index += 1) hash = Math.imul(hash ^ seed.charCodeAt(index), 16777619);
  let state = hash >>> 0;
  state = (state + 0x6d2b79f5) >>> 0;
  let t = state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const METRIC_SHARE: Record<InstagramMetric, number> = {
  views: 1,
  reach: 0.42,
  total_interactions: 0.035,
  follows: 0.0028,
  profile_views: 0.03,
  website_clicks: 0.0025,
};

function today() {
  return formatDate(new Date());
}

function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

/** One day's value of a metric: weekly rhythm, slow growth, noise, and the scenario's slump. */
function dailyValue(profile: DemoProfile, metric: InstagramMetric, date: string): number | null {
  if (date > today()) return null;
  const age = daysBetween(date, today());
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  const rhythm = [0.8, 1.05, 1.1, 1.0, 1.15, 1.2, 0.85][weekday];
  const growth = 1 - Math.min(age, 365) * 0.0007;
  const noise = 0.75 + random(`${profile.id}:${metric}:${date}`) * 0.5;
  // The silent account loses reach since it stopped posting.
  const slump = profile.scenario === "inactive" && age <= 7 ? 0.45 : 1;
  // The account with a hit gets a boost in the days after it.
  const boost = profile.scenario === "top" && age >= 2 && age <= 5 ? 1.6 : 1;
  return Math.max(0, Math.round(profile.dailyViews * METRIC_SHARE[metric] * rhythm * growth * noise * slump * boost));
}

function sum(values: Array<number | null>) {
  return values.reduce<number>((total, value) => total + (value ?? 0), 0);
}

/** Reach counts unique accounts: less than the sum of daily reach. */
function periodTotal(profile: DemoProfile, metric: InstagramMetric, start: string, end: string) {
  const days = listDays(start, end).filter((date) => date <= today());
  if (!days.length) return null;
  const total = sum(days.map((date) => dailyValue(profile, metric, date)));
  return metric === "reach" ? Math.round(total * 0.62) : total;
}

const CAPTIONS = [
  "Les nouveautés de la semaine sont arrivées",
  "Dans les coulisses de notre équipe",
  "Merci pour vos retours, on vous lit tous",
  "Le geste du jour, en vidéo",
  "Vous l’attendiez : c’est de retour",
  "Trois idées pour bien commencer la semaine",
  "Petit tour de la maison",
  "Le bon plan du week-end",
];

const TYPES: TopContent["type"][] = ["Reel", "Carrousel", "Publication", "Reel", "Carrousel"];

/** Square placeholder picture, so no image is fetched from the internet. */
function picture(profile: DemoProfile, index: number, type: TopContent["type"]) {
  const [from, to] = profile.palette;
  const angle = (index * 47) % 360;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="480" viewBox="0 0 480 480"><defs><linearGradient id="g" gradientTransform="rotate(${angle} .5 .5)"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs><rect width="480" height="480" fill="url(#g)"/><circle cx="${120 + ((index * 61) % 240)}" cy="${140 + ((index * 37) % 200)}" r="90" fill="#fff" opacity=".18"/><text x="240" y="430" font-family="Arial" font-size="34" font-weight="700" fill="#fff" text-anchor="middle" opacity=".9">${type} · DÉMO</text></svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

/** Interactions split roughly like on a real account: mostly likes, then shares, comments, saves. */
function interactions(views: number, chance: number) {
  const total = Math.round(views * (0.03 + chance * 0.03));
  const comments = Math.round(total * 0.08);
  const saves = Math.round(total * 0.05);
  const shares = Math.round(total * 0.12);
  return { interactions: total, likes: total - comments - saves - shares, comments, saves, shares };
}

/** The account's posts, newest first: one every three days or so over four months. */
function posts(profile: DemoProfile): TopContent[] {
  const list: TopContent[] = [];
  const now = Date.now();
  // The silent account has not posted for 15 days.
  let age = profile.scenario === "inactive" ? 15 : 1;
  for (let index = 0; age <= 120; index += 1) {
    const type = TYPES[index % TYPES.length];
    const usual = profile.dailyViews * (type === "Reel" ? 2.2 : type === "Carrousel" ? 1.3 : 0.9);
    let factor = 0.8 + random(`${profile.id}:post:${index}`) * 0.4;
    if (profile.scenario === "top" && index === 1) factor = 3.4;
    if (profile.scenario === "flop" && index === 1) factor = 0.22;
    const views = Math.round(usual * factor);
    const hour = 9 + Math.floor(random(`${profile.id}:hour:${index}`) * 10);
    const publishedAt = new Date(now - age * DAY_MS);
    publishedAt.setUTCHours(hour, 0, 0, 0);
    list.push({
      id: `${profile.id}_post_${index}`,
      caption: CAPTIONS[index % CAPTIONS.length],
      type,
      publishedAt: publishedAt.toISOString(),
      imageUrl: picture(profile, index, type),
      permalink: "https://www.instagram.com/",
      views,
      reach: Math.round(views * 0.68),
      ...interactions(views, random(`${profile.id}:int:${index}`)),
    });
    // The account with a hit posted it four days ago; the one with a flop, five days ago.
    age += index === 0 && profile.scenario !== "inactive" ? (profile.scenario === "top" ? 3 : 4) : 2 + Math.floor(random(`${profile.id}:gap:${index}`) * 3);
  }
  return list;
}

function monthEnd(month: string) {
  const [year, index] = month.split("-").map(Number);
  return formatDate(new Date(Date.UTC(year, index, 0)));
}

function history(profile: DemoProfile, end: string): Record<InstagramMetric, MonthlyMetric[]> {
  const months: string[] = [];
  const cursor = new Date(`${HISTORY_START_MONTH}-01T00:00:00Z`);
  while (formatDate(cursor).slice(0, 7) <= end.slice(0, 7)) {
    months.push(formatDate(cursor).slice(0, 7));
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  return Object.fromEntries(
    METRIC_ORDER.map((metric) => [
      metric,
      months.map((month) => {
        const start = `${month}-01`;
        const last = monthEnd(month);
        const covered = last > today() ? today() : last;
        return {
          month,
          value: periodTotal(profile, metric, start, covered),
          status: covered < last ? ("partial" as const) : ("meta" as const),
          coveredDays: daysBetween(start, covered) + 1,
          totalDays: daysBetween(start, last) + 1,
        };
      }),
    ]),
  ) as Record<InstagramMetric, MonthlyMetric[]>;
}

export function demoReport(id: string, start: string, end: string): ReportData {
  const profile = demoProfile(id);
  if (!profile) throw new Error("Compte de démonstration inconnu.");
  const previous = previousPeriod(start, end);
  const metrics = Object.fromEntries(
    METRIC_ORDER.map((metric) => {
      const daily: DailyView[] = listDays(start, end).map((date) => ({ date, value: dailyValue(profile, metric, date) }));
      const total = periodTotal(profile, metric, start, end);
      const previousTotal = periodTotal(profile, metric, previous.start, previous.end);
      const data: MetricData = {
        metric,
        total,
        previousTotal,
        evolution: calculateEvolution(total, previousTotal),
        daily,
        consistency: metric === "reach" ? { status: "unavailable", dailySum: null } : checkConsistency(daily, total),
      };
      return [metric, data];
    }),
  ) as Record<InstagramMetric, MetricData>;
  const all = posts(profile);
  const inPeriod = (item: TopContent, from: string, to: string) => item.publishedAt.slice(0, 10) >= from && item.publishedAt.slice(0, 10) <= to;
  const current = all.filter((item) => inPeriod(item, start, end));
  const before = all.filter((item) => inPeriod(item, previous.start, previous.end));
  const stats = (items: TopContent[]) => ({ posts: items.length, interactions: sum(items.map((item) => item.interactions)) });
  return {
    account: { id: profile.id, username: profile.username, followersCount: profile.followers },
    period: { start, end },
    previousPeriod: previous,
    metrics,
    history: history(profile, end),
    topContent: [...current].sort((a, b) => (b.views ?? 0) - (a.views ?? 0)).slice(0, 3),
    postStats: { current: stats(current), previous: stats(before) },
  };
}

/** What the alerts read for a demo account (same shape as the Instagram one). */
export function demoMonitoringSnapshot(id: string) {
  const profile = demoProfile(id);
  if (!profile) throw new Error("Compte de démonstration inconnu.");
  const day = today();
  const window = (from: number, to: number, metric: InstagramMetric) => periodTotal(profile, metric, addDays(day, from), addDays(day, to));
  return {
    followersCount: profile.followers,
    posts: posts(profile).slice(0, 30),
    views: { current: window(-7, -1, "views"), previous: window(-14, -8, "views") },
    reach: { current: window(-7, -1, "reach"), previous: window(-14, -8, "reach") },
    month: (() => {
      const month = monthToDate(day);
      const compared = (metric: InstagramMetric) => ({
        current: periodTotal(profile, metric, month.start, month.end),
        previous: periodTotal(profile, metric, month.previousStart, month.previousEnd),
      });
      return {
        ...month,
        views: compared("views"),
        reach: compared("reach"),
        interactions: compared("total_interactions"),
        follows: compared("follows"),
      };
    })(),
  };
}
