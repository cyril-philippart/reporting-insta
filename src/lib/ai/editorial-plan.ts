import type { PerformanceSummary } from "../calendar/performance";
import { CAPTION_MAX, parseHashtags } from "../calendar/rules";
import { POST_FORMATS, type PostFormat } from "../calendar/types";
import { suggestionKey, type PlanCounts } from "../calendar/plan-keys";
import { lineBreaks } from "../calendar/steps";
import { askAi, type AiProvider } from "./provider";

/**
 * Monthly editorial plan written by the AI from the account's performance summary: what
 * worked, what worked less, and dated post suggestions (format, idea, caption, hashtags, why).
 * Everything it returns is checked here before it reaches the calendar.
 */
export type PlanSuggestion = {
  date: string;
  time: string;
  format: PostFormat;
  title: string;
  idea: string;
  caption: string;
  hashtags: string;
  why: string;
  /** Instagram ids of the account's own posts that illustrate the idea (absent from older plans). */
  examples?: string[];
};

/** One of the account's past posts, as shown to the AI: "P1", "P2"… stand for their ids. */
export type LibraryPost = { ref: string; date: string; format: PostFormat; views: number | null; interactions: number | null; caption: string };

export type EditorialPlan = {
  analysis: { works: string[]; weaker: string[]; recommendations: string[] };
  posts: PlanSuggestion[];
};

export type PlanRequest = {
  username: string;
  /** "2027-01". */
  month: string;
  counts: PlanCounts;
  context: string;
  summary: PerformanceSummary;
  /** Posts already in the calendar that month, so the plan fits around them. */
  planned: Array<{ date: string; format: PostFormat }>;
  /** First day that can still be planned (today), "YYYY-MM-DD". */
  from: string;
  /** The account's latest posts, for the AI to point at as visual examples. */
  library?: LibraryPost[];
  /** Full captions of the account's best posts, as models of its voice. */
  styleExamples?: string[];
  /** The AI that writes the plan (ChatGPT by default). */
  provider?: AiProvider;
  /** One of that AI's models (its default otherwise). */
  model?: string;
};

const WEEKDAYS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];

/** Days of the month that can still be planned, with their weekday ("2027-01-04 (lundi)"). */
export function plannableDays(month: string, from: string) {
  const [year, index] = month.split("-").map(Number);
  const days: string[] = [];
  for (let day = 1; day <= new Date(Date.UTC(year, index, 0)).getUTCDate(); day += 1) {
    const date = new Date(Date.UTC(year, index - 1, day));
    const key = date.toISOString().slice(0, 10);
    if (key >= from) days.push(`${key} (${WEEKDAYS[date.getUTCDay()]})`);
  }
  return days;
}

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["analysis", "posts"],
  properties: {
    analysis: {
      type: "object",
      additionalProperties: false,
      required: ["works", "weaker", "recommendations"],
      properties: {
        works: { type: "array", items: { type: "string" } },
        weaker: { type: "array", items: { type: "string" } },
        recommendations: { type: "array", items: { type: "string" } },
      },
    },
    posts: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["date", "time", "format", "title", "idea", "caption", "hashtags", "why", "examples"],
        properties: {
          date: { type: "string", description: "YYYY-MM-DD, un des jours fournis" },
          time: { type: "string", description: "HH:MM, heure de Paris" },
          format: { type: "string", enum: [...POST_FORMATS] },
          title: { type: "string", description: "Titre court de l’idée, 3 à 8 mots" },
          idea: { type: "string", description: "Ce qu’il faut montrer : visuels, plans, déroulé" },
          caption: { type: "string", description: "Légende prête à publier, sans hashtags ; pour une story : le texte à écrire sur la story" },
          hashtags: { type: "array", items: { type: "string" } },
          why: { type: "string", description: "Pourquoi ce post, ce format et ce créneau, d’après les statistiques" },
          examples: { type: "array", items: { type: "string" }, description: "1 à 3 références (P1, P2…) de posts du compte qui illustrent le visuel" },
        },
      },
    },
  },
} as const;

/** How a caption is written: shared by the plan and by the caption rewritten on request. */
export const CAPTION_RULES = `- caption : c’est le texte publié, il doit donner envie de lire jusqu’au bout. Rédige comme un community manager expérimenté qui connaît le métier du client, pas comme une publicité.
  • Accroche : la première ligne (ce qu’on voit avant « … plus ») doit arrêter le défilement : une question qui touche la cible, un détail surprenant, une coulisse, une tension, un chiffre réel du métier, une promesse concrète. Jamais une phrase générique ou une banalité. Varie le type d’accroche d’un post à l’autre.
  • Corps : raconte quelque chose de précis tiré de l’idée du post (un geste, une matière, un lieu, un moment, une personne, un avant/après, une erreur évitée, un conseil). Apporte une vraie valeur : apprendre, comprendre, ressentir ou se projeter. Phrases courtes, rythme varié, une idée par ligne, lignes vides pour aérer.
  • Fin : un appel à l’action adapté et varié d’un post à l’autre : question ouverte à laquelle on a envie de répondre, inviter à enregistrer (conseils), à partager ou identifier quelqu’un, à écrire en message privé, à passer, réserver ou visiter le lien en bio. Pas plus d’un appel à l’action.
  • Longueur selon le format : reel 2 à 5 lignes, percutant (la vidéo porte le message) ; carrousel 5 à 12 lignes qui donnent envie de faire défiler (« swipe » sous-entendu, sans l’écrire forcément) ; publication 4 à 10 lignes, storytelling.
  • Style : reprends le ton, le vocabulaire et la mise en forme de exemplesDeLegendes (longueur des phrases, emojis, sauts de ligne) sans les recopier. Emojis seulement si le compte en utilise, comme repères visuels en début de ligne plutôt qu’en fin de phrase.
  • Interdits : « Découvrez », « N’hésitez pas », « Plongez dans », « Rendez-vous », « magique », « incontournable », « sublime », « pépite », « un véritable », « au cœur de », « l’art de », « bien plus qu’un », « que demander de plus », les points d’exclamation en série, les superlatifs vides, les phrases qui pourraient s’appliquer à n’importe quel compte, et toute information non fournie (prix, dates, noms, adresses, chiffres inventés).
  • Pas de hashtags dans la légende. Retours à la ligne avec de vrais sauts de ligne.`;

/** How hashtags are chosen: shared by the plan and by the hashtags rewritten on request. */
export const HASHTAG_RULES = `- hashtags : 8 à 15 hashtags, sans le symbole #, choisis pour que le post soit trouvé par la bonne cible : un mélange de hashtags de niche précis sur le sujet du post (le geste, la matière, le type de projet), du secteur et du métier, de la ville ou du quartier si on les connaît, et 1 ou 2 plus larges. Reprends le ou les hashtags de marque que le compte utilise dans exemplesDeLegendes. Pas de hashtags génériques sans rapport (love, instagood, photooftheday…), pas de doublons, en minuscules sans accents ni espaces.`;

const INSTRUCTIONS = `Tu es le stratège social media d’une agence de communication française. À partir des statistiques Instagram d’un compte client, tu analyses ce qui fonctionne et tu proposes son calendrier éditorial du mois.

Règles :
- Appuie-toi uniquement sur les statistiques fournies. N’invente aucun chiffre. Si un écart est faible ou repose sur peu de posts, dis-le avec prudence.
- analysis.works : 3 à 5 constats sur ce qui marche le mieux (format, jour, horaire, type de sujet, longueur de légende, hashtags), chacun en une phrase concrète.
- analysis.weaker : 2 à 4 constats sur ce qui marche moins bien.
- analysis.recommendations : 3 à 5 recommandations actionnables pour le mois.
- posts : exactement nombreDemande.publicationsEtCarrousels posts au format Publication ou Carrousel (à toi de choisir lequel selon ce qui marche et le sujet), exactement nombreDemande.reels au format Reel et exactement nombreDemande.stories au format Story, uniquement sur les jours fournis.
- Publications, carrousels et reels : jamais deux le même jour, répartis sur le mois. Évite les jours déjà occupés par des posts planifiés. Privilégie les jours et horaires qui performent, tout en gardant de la variété et en testant ponctuellement autre chose pour apprendre.
- Stories : au plus une par jour ; elles peuvent tomber le jour d’un post (pour le relayer ou montrer ses coulisses) ou les jours sans post (pour garder le lien). Elles servent la proximité : coulisses, sondage, question, avant/après, quiz, compte à rebours, relais d’un post récent. Pour une story : idea = les écrans à montrer (1 à 4, numérotés « 1) … 2) … » s’il y en a plusieurs) et le sticker à utiliser ; caption = le texte court à écrire sur la story (1 à 3 lignes, pas de hashtags) ; hashtags = liste vide ; examples = liste vide si rien ne convient.
- Inspire-toi des sujets et du ton des meilleurs posts (sans les recopier) et tiens compte du contexte du mois s’il est donné (temps forts, promotions, fermetures).
- Déduis le ton et l’adresse (tu/vous) de exemplesDeLegendes.
${CAPTION_RULES}
${HASHTAG_RULES}
- idea : ce qu’il faut photographier ou filmer, concrètement (pour un reel : les plans et le déroulé ; pour un carrousel : le contenu de chaque visuel ; pour une story : les écrans).
- why : une phrase qui relie le choix aux statistiques.
- examples : 1 à 3 références (P1, P2…) prises dans postsDuCompte, choisies pour montrer à quoi le visuel pourrait ressembler (même sujet, même type de prise de vue, même ambiance ou même format). Préfère les posts qui ont bien marché. Liste vide si aucun ne convient. Ne cite jamais ces références dans les autres champs : elles sont affichées à part, en images.`;


const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Drops the sentences that mention library references ("P7"): the pictures show them already. */
export function withoutReferences(text: string) {
  return text
    .split(/(?<=[.!?])\s+/)
    .filter((sentence) => !/\bP\d{1,3}\b/.test(sentence))
    .join(" ")
    .trim();
}

/**
 * Keeps only valid suggestions: a plannable day, a real time and format, at most one post or
 * reel and one story per day, and no more of each kind than asked.
 */
export function cleanPlan(raw: unknown, request: Pick<PlanRequest, "month" | "counts" | "from">, refs: Record<string, string> = {}): EditorialPlan {
  const value = (raw ?? {}) as { analysis?: Record<string, unknown>; posts?: unknown[] };
  const list = (items: unknown) => (Array.isArray(items) ? items.map(String).map((item) => item.trim()).filter(Boolean).slice(0, 6) : []);
  const days = new Set(plannableDays(request.month, request.from).map((day) => day.slice(0, 10)));
  const used = new Set<string>();
  const left = { feed: request.counts.feed, reels: request.counts.reels, stories: request.counts.stories };
  const kind = (format: PostFormat) => (format === "Story" ? "stories" : format === "Reel" ? "reels" : "feed");
  const posts: PlanSuggestion[] = [];
  for (const item of Array.isArray(value.posts) ? value.posts : []) {
    const post = (item ?? {}) as Record<string, unknown>;
    const date = String(post.date ?? "");
    const format = post.format as PostFormat;
    if (!days.has(date) || !POST_FORMATS.includes(format)) continue;
    const key = suggestionKey({ date, format });
    if (used.has(key) || left[kind(format)] < 1) continue;
    used.add(key);
    left[kind(format)] -= 1;
    const story = format === "Story";
    const tags = Array.isArray(post.hashtags) ? post.hashtags.map(String).join(" ") : String(post.hashtags ?? "");
    posts.push({
      date,
      time: TIME.test(String(post.time)) ? String(post.time) : "12:00",
      format,
      title: String(post.title ?? "").trim().slice(0, 120) || "Idée de post",
      idea: withoutReferences(String(post.idea ?? "")).slice(0, 1200),
      caption: lineBreaks(String(post.caption ?? "")).trim().slice(0, story ? 300 : CAPTION_MAX - 400),
      hashtags: story ? "" : parseHashtags(tags).slice(0, 15).join(" "),
      why: withoutReferences(String(post.why ?? "")).slice(0, 400),
      examples: [...new Set((Array.isArray(post.examples) ? post.examples : []).map((ref) => refs[String(ref).trim().toUpperCase()]).filter(Boolean))].slice(0, 3),
    });
  }
  // By day, the post before the story.
  posts.sort((a, b) => a.date.localeCompare(b.date) || Number(a.format === "Story") - Number(b.format === "Story"));
  return {
    analysis: { works: list(value.analysis?.works), weaker: list(value.analysis?.weaker), recommendations: list(value.analysis?.recommendations) },
    posts,
  };
}

/**
 * Asks for the plan. `refs` maps the library's "P1"… to Instagram ids, so the examples come
 * back as ids of real posts of the account.
 */
export async function generateEditorialPlan(request: PlanRequest, refs: Record<string, string> = {}): Promise<EditorialPlan> {
  const days = plannableDays(request.month, request.from);
  if (!days.length) throw new Error("Ce mois est déjà passé : choisissez un mois à venir.");
  const facts = {
    compte: request.username,
    mois: request.month,
    nombreDemande: {
      publicationsEtCarrousels: request.counts.feed,
      reels: request.counts.reels,
      stories: Math.min(request.counts.stories, days.length),
    },
    joursDisponibles: days,
    joursDejaOccupes: request.planned,
    contexteDuMois: request.context || null,
    statistiques: request.summary,
    postsDuCompte: request.library ?? [],
    exemplesDeLegendes: request.styleExamples ?? [],
  };
  const text = await askAi({
    provider: request.provider ?? "openai",
    model: request.model,
    instructions: INSTRUCTIONS,
    input: JSON.stringify(facts),
    schema: { name: "editorial_plan", schema: SCHEMA },
    maxTokens: 16_000,
    timeoutMs: 240_000,
    label: "editorial-plan",
    failMessage: "Le planning n’a pas pu être généré. Réessayez dans un instant.",
  });
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("La réponse de l’IA est incomplète. Réessayez, ou demandez moins de posts.");
  }
  const plan = cleanPlan(parsed, request, refs);
  if (!plan.posts.length) throw new Error("L’IA n’a proposé aucun post utilisable. Réessayez.");
  return plan;
}
