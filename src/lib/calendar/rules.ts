/**
 * Instagram's limits for a planned post, shared by the editor and the API. A draft may be
 * incomplete (an idea pinned on a date); the rules apply once it goes to the client.
 */
import type { MediaKind, PostFormat, PostStatus } from "./types";

export const CAPTION_MAX = 2200;
export const HASHTAGS_MAX = 30;
export const CAROUSEL_MAX = 10;
export const IMAGE_MAX_BYTES = 8 * 1024 * 1024;
export const VIDEO_MAX_BYTES = 300 * 1024 * 1024;

export const IMAGE_TYPES = ["image/jpeg", "image/png"];
export const VIDEO_TYPES = ["video/mp4", "video/quicktime"];

export const STATUS_LABELS: Record<PostStatus, string> = {
  draft: "Brouillon",
  pending: "À valider",
  changes: "Modification demandée",
  approved: "Validé",
  published: "Publié",
};

/** "#noel, fetes  #Noel" → ["#noel", "#fetes"]: one per word, # added, duplicates removed (case ignored). */
export function parseHashtags(text: string): string[] {
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const raw of text.split(/[\s,;]+/)) {
    const word = raw.replace(/^#+/, "").replace(/[^\p{L}\p{N}_]/gu, "");
    if (!word || seen.has(word.toLowerCase())) continue;
    seen.add(word.toLowerCase());
    tags.push(`#${word}`);
  }
  return tags;
}

/** The text Instagram will show: caption, then the hashtags on their own paragraph. */
export function fullCaption(caption: string, hashtags: string) {
  const tags = parseHashtags(hashtags).join(" ");
  return [caption.trim(), tags].filter(Boolean).join("\n\n");
}

export function mediaKind(mime: string): MediaKind | null {
  if (IMAGE_TYPES.includes(mime)) return "image";
  if (VIDEO_TYPES.includes(mime)) return "video";
  return null;
}

/** The real type of an uploaded file from its first bytes (the browser's type is not trusted). */
export function sniffMime(head: Uint8Array): string | null {
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return "image/jpeg";
  if (head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47) return "image/png";
  const box = String.fromCharCode(...head.slice(4, 12));
  if (box.startsWith("ftyp")) return box.slice(4, 6) === "qt" ? "video/quicktime" : "video/mp4";
  return null;
}

export function maxBytes(kind: MediaKind) {
  return kind === "image" ? IMAGE_MAX_BYTES : VIDEO_MAX_BYTES;
}

/** What still blocks the post from going to the client, in French; empty when it is ready. */
export function postProblems(post: { format: PostFormat; caption: string; hashtags: string; media: Array<{ kind: MediaKind }> }): string[] {
  const problems: string[] = [];
  const images = post.media.filter((media) => media.kind === "image").length;
  const videos = post.media.length - images;
  if (post.format === "Publication" && (images !== 1 || videos))
    problems.push("Une publication contient une seule photo.");
  if (post.format === "Reel" && (videos !== 1 || images))
    problems.push("Un reel contient une seule vidéo.");
  if (post.format === "Story" && post.media.length !== 1)
    problems.push("Une story contient une seule photo ou vidéo, de préférence verticale.");
  if (post.format === "Carrousel" && (post.media.length < 2 || post.media.length > CAROUSEL_MAX))
    problems.push(`Un carrousel contient de 2 à ${CAROUSEL_MAX} photos ou vidéos.`);
  if (fullCaption(post.caption, post.hashtags).length > CAPTION_MAX)
    problems.push(`La légende et les hashtags dépassent ${CAPTION_MAX.toLocaleString("fr-FR")} caractères.`);
  if (parseHashtags(post.hashtags).length > HASHTAGS_MAX)
    problems.push(`Instagram accepte ${HASHTAGS_MAX} hashtags au maximum.`);
  return problems;
}
