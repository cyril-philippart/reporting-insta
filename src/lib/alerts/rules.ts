import type { TopContent } from "../reporting/types";

export const ALERT_KINDS = ["post_top", "post_low", "inactive", "visibility", "technical"] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];
/** critical: something is broken · warning: worth a look · positive: good news. */
export type AlertTone = "critical" | "warning" | "positive";

export type AlertDraft = {
  /** Stable identity: the same situation keeps the same key, so a dismissed alert stays hidden. */
  key: string;
  kind: AlertKind;
  tone: AlertTone;
  title: string;
  detail: string;
  /** Post permalink, when the alert is about one post. */
  url: string | null;
  imageUrl: string | null;
};

export type MonitoringSnapshot = {
  /** Most recent posts (stories excluded), newest first, with their lifetime insights. */
  posts: TopContent[];
  /** Last 7 full days against the 7 days before. */
  views: { current: number | null; previous: number | null };
  reach: { current: number | null; previous: number | null };
};

const DAY_MS = 86_400_000;
/** A post needs two days of distribution before it is compared. */
export const POST_MIN_AGE_DAYS = 2;
/** A flop is only called after three days: late starters catch up. */
export const POST_LOW_MIN_AGE_DAYS = 3;
/** Posts older than this no longer raise an alert. */
export const POST_MAX_AGE_DAYS = 10;
export const BASELINE_SIZE = 20;
export const BASELINE_MIN_POSTS = 5;
export const TOP_RATIO = 2;
export const LOW_RATIO = 0.4;
export const INACTIVE_DAYS = 10;
export const DROP_THRESHOLD = -0.3;
/** Below this, a drop is noise (a small account going from 90 to 50 views). */
export const DROP_MIN_PREVIOUS = 300;
/** Warn when Meta's announced expiry is this close (automatic renewal must have failed). */
export const TOKEN_EXPIRY_WARNING_DAYS = 7;

const number = new Intl.NumberFormat("fr-FR");
const ratioFormat = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
const dayFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", timeZone: "Europe/Paris" });

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function ageDays(publishedAt: string, now: Date) {
  return (now.getTime() - Date.parse(publishedAt)) / DAY_MS;
}

function article(type: TopContent["type"]) {
  return type === "Reel" ? "Ce Reel" : type === "Carrousel" ? "Ce carrousel" : "Cette publication";
}

function published(type: TopContent["type"]) {
  return type === "Publication" ? "publiée" : "publié";
}

/** Usual views of a post: median of the posts published before it, of the same format when there are enough. */
function baselineFor(post: TopContent, posts: TopContent[]) {
  const older = posts.filter((item) => item.id !== post.id && item.publishedAt < post.publishedAt && item.views !== null);
  const sameType = older.filter((item) => item.type === post.type);
  const pool = (sameType.length >= BASELINE_MIN_POSTS ? sameType : older).slice(0, BASELINE_SIZE);
  if (pool.length < BASELINE_MIN_POSTS) return null;
  return median(pool.map((item) => item.views as number));
}

export function postAlerts(accountId: string, posts: TopContent[], now: Date): AlertDraft[] {
  const sorted = [...posts].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  return sorted.flatMap((post): AlertDraft[] => {
    const age = ageDays(post.publishedAt, now);
    if (post.views === null || age < POST_MIN_AGE_DAYS || age > POST_MAX_AGE_DAYS) return [];
    const baseline = baselineFor(post, sorted);
    if (!baseline) return [];
    const ratio = post.views / baseline;
    const when = dayFormat.format(new Date(post.publishedAt));
    const common = { url: post.permalink, imageUrl: post.imageUrl };
    if (ratio >= TOP_RATIO)
      return [{
        key: `post_top:${accountId}:${post.id}`,
        kind: "post_top",
        tone: "positive",
        title: "Post au-dessus de la moyenne",
        detail: `${article(post.type)} ${published(post.type)} le ${when} a ${ratioFormat.format(ratio)} × plus de vues que d’habitude (${number.format(post.views)} vues contre ${number.format(Math.round(baseline))} en moyenne).`,
        ...common,
      }];
    if (ratio <= LOW_RATIO && age >= POST_LOW_MIN_AGE_DAYS)
      return [{
        key: `post_low:${accountId}:${post.id}`,
        kind: "post_low",
        tone: "warning",
        title: "Post en dessous de la moyenne",
        detail: `${article(post.type)} ${published(post.type)} le ${when} a ${Math.round((1 - ratio) * 100)} % de vues en moins que d’habitude (${number.format(post.views)} vues contre ${number.format(Math.round(baseline))} en moyenne).`,
        ...common,
      }];
    return [];
  });
}

export function inactivityAlert(accountId: string, posts: TopContent[], now: Date): AlertDraft | null {
  const latest = [...posts].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))[0];
  if (!latest)
    return {
      key: `inactive:${accountId}:none`,
      kind: "inactive",
      tone: "warning",
      title: "Aucune publication trouvée",
      detail: "Ce compte n’a encore rien publié (hors stories). Pensez à programmer un premier contenu.",
      url: null,
      imageUrl: null,
    };
  const days = Math.floor(ageDays(latest.publishedAt, now));
  if (days < INACTIVE_DAYS) return null;
  return {
    // A new post ends this alert; the next silence starts a new one.
    key: `inactive:${accountId}:${latest.id}`,
    kind: "inactive",
    tone: "warning",
    title: `Aucune publication depuis ${days} jours`,
    detail: `Dernier post le ${dayFormat.format(new Date(latest.publishedAt))}. Pensez à relancer le client ou à programmer un contenu.`,
    url: null,
    imageUrl: null,
  };
}

/** Monday of the week (Paris), so a dismissed drop comes back the next week if it lasts. */
export function weekKey(now: Date) {
  const paris = new Date(now.toLocaleString("en-US", { timeZone: "Europe/Paris" }));
  const monday = new Date(Date.UTC(paris.getFullYear(), paris.getMonth(), paris.getDate() - ((paris.getDay() + 6) % 7)));
  return monday.toISOString().slice(0, 10);
}

function drop(metric: { current: number | null; previous: number | null }) {
  if (metric.current === null || metric.previous === null || metric.previous < DROP_MIN_PREVIOUS) return null;
  const change = (metric.current - metric.previous) / metric.previous;
  return change <= DROP_THRESHOLD ? change : null;
}

export function visibilityAlert(accountId: string, snapshot: MonitoringSnapshot, now: Date): AlertDraft | null {
  const parts = (
    [
      ["Vues", snapshot.views],
      ["Couverture", snapshot.reach],
    ] as const
  ).flatMap(([label, metric]) => {
    const change = drop(metric);
    return change === null
      ? []
      : [`${label} : −${Math.round(-change * 100)} % (${number.format(metric.current as number)} contre ${number.format(metric.previous as number)})`];
  });
  if (!parts.length) return null;
  return {
    key: `visibility:${accountId}:${weekKey(now)}`,
    kind: "visibility",
    tone: "warning",
    title: "Visibilité en baisse",
    detail: `7 derniers jours comparés aux 7 précédents. ${parts.join(" · ")}.`,
    url: null,
    imageUrl: null,
  };
}

export function evaluateSnapshot(accountId: string, snapshot: MonitoringSnapshot, now = new Date()): AlertDraft[] {
  return [
    ...postAlerts(accountId, snapshot.posts, now),
    inactivityAlert(accountId, snapshot.posts, now),
    visibilityAlert(accountId, snapshot, now),
  ].filter((alert): alert is AlertDraft => alert !== null);
}

export type TechnicalReason = "token_invalid" | "api_blocked" | "account_missing" | "token_expiring";

const TECHNICAL: Record<TechnicalReason, { title: string; detail: string }> = {
  token_invalid: {
    title: "Token Instagram expiré",
    detail: "Les statistiques ne peuvent plus être récupérées. Ajoutez un nouveau token depuis Paramètres comptes.",
  },
  api_blocked: {
    title: "Accès Instagram bloqué par Meta",
    detail: "Meta bloque l’accès API de ce compte. Vérifiez l’application Meta et les alertes de sécurité du compte.",
  },
  account_missing: {
    title: "Compte Instagram inaccessible",
    detail: "Le compte n’a pas pu être lu. Vérifiez qu’il est toujours professionnel et que le token est valide.",
  },
  token_expiring: {
    title: "Token Instagram bientôt expiré",
    detail: "Le renouvellement automatique n’a pas abouti.",
  },
};

export function technicalAlert(accountId: string, reason: TechnicalReason, expiresAt?: string): AlertDraft {
  const base = TECHNICAL[reason];
  return {
    key: `technical:${accountId}:${reason}`,
    kind: "technical",
    tone: "critical",
    title: base.title,
    detail:
      reason === "token_expiring" && expiresAt
        ? `${base.detail} Il expire le ${dayFormat.format(new Date(expiresAt))} : ajoutez un nouveau token depuis Paramètres comptes avant cette date.`
        : base.detail,
    url: null,
    imageUrl: null,
  };
}

export function tokenExpiryAlert(accountId: string, expiresAt: string | null, now = new Date()): AlertDraft | null {
  if (!expiresAt) return null;
  const left = (Date.parse(expiresAt) - now.getTime()) / DAY_MS;
  if (Number.isNaN(left) || left > TOKEN_EXPIRY_WARNING_DAYS) return null;
  return technicalAlert(accountId, left <= 0 ? "token_invalid" : "token_expiring", expiresAt);
}
