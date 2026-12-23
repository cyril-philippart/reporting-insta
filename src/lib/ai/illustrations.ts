import type { PlanSuggestion } from "./editorial-plan";

/**
 * Pictures of the visuals a suggestion asks for (one per carousel slide or reel shot): free
 * Unsplash photos, found with search words the AI writes for each visual. Not the client's
 * pictures, just enough to see the idea at a glance.
 */
export { OPENAI_CREDIT_MESSAGE } from "./provider";

export const UNSPLASH_MISSING_MESSAGE =
  "Les photos d’illustration ne sont pas configurées : ajoutez la clé UNSPLASH_ACCESS_KEY (gratuite sur unsplash.com/developers).";

/** At most this many pictures for one post (a carousel has up to 10 slides). */
export const MAX_ILLUSTRATIONS = 10;

/** One photo found for a visual, with its credit and the link Unsplash wants called on use. */
export type StockPhoto = { photoId: string; photographer: string; photographerUrl: string; url: string; src: string; downloadLocation: string };

type OpenAIResponse = { output?: Array<{ content?: Array<{ type?: string; text?: string }> }> };

const QUERY_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: { queries: { type: "array", items: { type: "string" } } },
  required: ["queries"],
};

/** Fallback search words when the AI is unavailable: the start of the visual's description. */
export function fallbackQuery(text: string) {
  return text
    .replace(/[«»"“”().,;:!?…]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 6)
    .join(" ");
}

/** Keeps one query per visual, short and clean; fills the gaps with the fallback. */
export function cleanQueries(raw: unknown, visuals: string[]) {
  const list = Array.isArray(raw) ? raw : [];
  return visuals.map((visual, index) => {
    const item = list[index];
    const query = typeof item === "string" ? item.replace(/\s+/g, " ").trim().slice(0, 80) : "";
    return query ? { query, english: true } : { query: fallbackQuery(visual), english: false };
  });
}

/**
 * Asks the AI for English stock-photo search words, one set per visual (Unsplash finds much
 * more in English). Falls back to the French text when the AI does not answer.
 */
export async function searchQueries(post: Pick<PlanSuggestion, "format" | "title">, visuals: string[], intro = "") {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return cleanQueries([], visuals);
  try {
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL ?? "gpt-6-luna",
        instructions:
          "Pour chaque visuel décrit, écris une requête de recherche en anglais pour une banque de photos (Unsplash) : 2 à 5 mots concrets décrivant ce qu’on voit (objets, lieu, ambiance, action). Pas de nom de marque, pas de texte à lire, pas de mot abstrait. Une requête par visuel, dans le même ordre.",
        input: JSON.stringify({ format: post.format, sujet: post.title, contexte: intro || null, visuels: visuals }),
        text: { format: { type: "json_schema", name: "photo_queries", strict: true, schema: QUERY_SCHEMA } },
        max_output_tokens: 600,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) return cleanQueries([], visuals);
    const payload = (await response.json()) as OpenAIResponse;
    const text = payload.output?.flatMap((item) => item.content ?? []).find((item) => item.type === "output_text")?.text;
    return cleanQueries(text ? (JSON.parse(text) as { queries?: unknown }).queries : [], visuals);
  } catch {
    return cleanQueries([], visuals);
  }
}

type UnsplashPhoto = {
  id: string;
  urls?: { regular?: string };
  links?: { html?: string; download_location?: string };
  user?: { name?: string; links?: { html?: string } };
};

export class UnsplashError extends Error {}

function accessKey() {
  const key = process.env.UNSPLASH_ACCESS_KEY;
  if (!key) throw new UnsplashError(UNSPLASH_MISSING_MESSAGE);
  return key;
}

/** Portrait photos for a query (empty when nothing matches). */
export async function searchPhotos(query: string, english: boolean): Promise<StockPhoto[]> {
  const params = new URLSearchParams({ query, orientation: "portrait", per_page: "15", content_filter: "high" });
  if (!english) params.set("lang", "fr");
  const response = await fetch(`https://api.unsplash.com/search/photos?${params}`, {
    headers: { Authorization: `Client-ID ${accessKey()}`, "Accept-Version": "v1" },
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  if (response.status === 401 || response.status === 403) {
    const text = await response.text().catch(() => "");
    if (/rate limit/i.test(text)) throw new UnsplashError("Trop de recherches de photos pour l’instant (limite Unsplash : 50 par heure) : réessayez dans un moment.");
    throw new UnsplashError("La clé UNSPLASH_ACCESS_KEY est refusée par Unsplash : vérifiez-la.");
  }
  if (response.status === 429) throw new UnsplashError("Trop de recherches de photos pour l’instant (limite Unsplash : 50 par heure) : réessayez dans un moment.");
  if (!response.ok) throw new UnsplashError("Les photos n’ont pas pu être trouvées. Réessayez dans un instant.");
  const payload = (await response.json()) as { results?: UnsplashPhoto[] };
  return (payload.results ?? []).flatMap((photo) =>
    photo.urls?.regular && photo.links?.html && photo.links.download_location && photo.user?.name
      ? [
          {
            photoId: photo.id,
            src: photo.urls.regular,
            url: photo.links.html,
            downloadLocation: photo.links.download_location,
            photographer: photo.user.name,
            photographerUrl: photo.user.links?.html ?? photo.links.html,
          },
        ]
      : [],
  );
}

/**
 * Picks one photo among the first results, never one already used for this post, nor (when
 * possible) one shown before: "Autres photos" gives new ones.
 */
export function pickPhoto(photos: StockPhoto[], used: Set<string>, shownBefore: Set<string>, random = Math.random) {
  const fresh = photos.filter((photo) => !used.has(photo.photoId) && !shownBefore.has(photo.photoId));
  const pool = (fresh.length ? fresh : photos.filter((photo) => !used.has(photo.photoId))).slice(0, 8);
  return pool.length ? pool[Math.floor(random() * pool.length)] : null;
}

/** Tells Unsplash the photo is used, as its rules require (best effort). */
export async function trackDownload(downloadLocation: string) {
  const url = new URL(downloadLocation);
  if (url.hostname !== "api.unsplash.com") return;
  await fetch(url, { headers: { Authorization: `Client-ID ${accessKey()}`, "Accept-Version": "v1" }, cache: "no-store", signal: AbortSignal.timeout(10_000) }).catch(() => {});
}
