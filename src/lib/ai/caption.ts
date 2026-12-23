import { CAPTION_MAX, parseHashtags } from "../calendar/rules";
import { lineBreaks } from "../calendar/steps";
import { CAPTION_RULES, HASHTAG_RULES, type PlanSuggestion } from "./editorial-plan";
import { askAi, type AiProvider } from "./provider";

export type CaptionRequest = {
  username: string;
  post: Pick<PlanSuggestion, "format" | "title" | "idea" | "caption" | "hashtags">;
  /** What the user wrote or dictated: what to say, change, stress, the tone… Empty with onlyHashtags. */
  instruction: string;
  /** Keeps the caption, picks new hashtags only. */
  onlyHashtags?: boolean;
  /** Full captions of the account's best posts, as models of its voice. */
  styleExamples: string[];
  /** The AI that writes (ChatGPT by default). */
  provider?: AiProvider;
  /** One of that AI's models (its default otherwise). */
  model?: string;
};

/** The account's 5 most viewed captions, in full with their line breaks: its voice. */
export function bestCaptions(posts: Array<{ caption?: string | null; views: number | null; interactions: number | null }>) {
  return [...posts]
    .filter((post) => (post.caption ?? "").trim().length >= 40)
    .sort((a, b) => (b.views ?? b.interactions ?? 0) - (a.views ?? a.interactions ?? 0))
    .slice(0, 5)
    .map((post) => (post.caption ?? "").trim().slice(0, 1200));
}

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    caption: { type: "string", description: "Légende prête à publier, sans hashtags" },
    hashtags: { type: "array", items: { type: "string" } },
  },
  required: ["caption", "hashtags"],
};

const INSTRUCTIONS = `Tu es le community manager d’une agence de communication française. Tu écris la légende Instagram d’un post prévu, à partir des indications de l’agence.

Les indications (champ indications) ont été écrites ou dictées à voix haute : elles peuvent être familières, sans ponctuation ou contenir des hésitations. Comprends l’intention et suis-la en priorité : ce qu’il faut dire, les faits, les noms, le ton, la longueur, ce qu’il faut changer dans la légende actuelle. N’utilise que les faits donnés par les indications ou par le post : n’en invente aucun.

${CAPTION_RULES}
${HASHTAG_RULES}
- Les hashtags doivent coller à la nouvelle légende.
- Si le format est Story : caption est le texte court à écrire sur la story (1 à 3 lignes, une question ou un sondage si c’est pertinent), sans hashtags, et hashtags est une liste vide.`;

const HASHTAG_INSTRUCTIONS = `Tu es le community manager d’une agence de communication française. Tu choisis les hashtags Instagram d’un post prévu, d’après son sujet, son idée et sa légende (legendeActuelle). Ne change pas la légende : renvoie-la telle quelle dans caption.

${HASHTAG_RULES}
- Propose une sélection différente de hashtagsActuels quand c’est possible, en gardant le hashtag de marque.`;

/** Writes (or rewrites) one post's caption from the agency's own words. */
export async function generateCaption(request: CaptionRequest) {
  const facts = {
    compte: request.username,
    format: request.post.format,
    sujet: request.post.title,
    idee: request.post.idea,
    legendeActuelle: request.post.caption,
    hashtagsActuels: request.post.hashtags,
    indications: request.instruction,
    exemplesDeLegendes: request.styleExamples,
  };
  const text = await askAi({
    provider: request.provider ?? "openai",
    model: request.model,
    instructions: request.onlyHashtags ? HASHTAG_INSTRUCTIONS : INSTRUCTIONS,
    input: JSON.stringify(facts),
    schema: { name: "caption", schema: SCHEMA },
    maxTokens: 2_000,
    timeoutMs: 90_000,
    label: "caption",
    failMessage: "La légende n’a pas pu être écrite. Réessayez dans un instant.",
  });
  let parsed: { caption?: unknown; hashtags?: unknown } = {};
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    /* handled below */
  }
  const caption = request.onlyHashtags ? request.post.caption : lineBreaks(String(parsed.caption ?? "")).trim().slice(0, CAPTION_MAX - 400);
  if (!caption) throw new Error("La légende n’a pas pu être écrite. Réessayez dans un instant.");
  const tags = Array.isArray(parsed.hashtags) ? parsed.hashtags.map(String).join(" ") : "";
  if (request.post.format === "Story") return { caption: caption.slice(0, 300), hashtags: "" };
  return { caption, hashtags: parseHashtags(tags).slice(0, 15).join(" ") || request.post.hashtags };
}
