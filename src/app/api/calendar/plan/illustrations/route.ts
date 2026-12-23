import { NextResponse } from "next/server";
import { MAX_ILLUSTRATIONS, pickPhoto, searchPhotos, searchQueries, trackDownload, UNSPLASH_MISSING_MESSAGE, UnsplashError, type StockPhoto } from "@/lib/ai/illustrations";
import { requireAdmin } from "@/lib/auth/access";
import { getSavedPlan, illustrationsOf, setIllustrations, type PlanIllustration } from "@/lib/calendar/plans";
import { suggestionKey } from "@/lib/calendar/plan-keys";
import { ideaParts } from "@/lib/calendar/steps";

/**
 * POST { accountId, key } — finds a free Unsplash photo for each visual of one suggestion of
 * the account's saved plan (each carousel slide, each reel shot, or the single photo),
 * replacing the previous ones. The AI writes the search words; Unsplash is free.
 */
export async function POST(request: Request) {
  const access = await requireAdmin();
  if (access.response) return access.response;
  const body = (await request.json().catch(() => ({}))) as { accountId?: string; key?: string };
  const accountId = String(body.accountId ?? "");
  const saved = getSavedPlan(accountId);
  const post = saved?.plan.posts.find((item) => suggestionKey(item) === body.key);
  if (!saved || !post) return NextResponse.json({ error: "Ce post ne fait plus partie du planning." }, { status: 404 });
  if (!process.env.UNSPLASH_ACCESS_KEY) return NextResponse.json({ error: UNSPLASH_MISSING_MESSAGE }, { status: 503 });

  const { intro, steps } = ideaParts(post.idea);
  const visuals = (steps.length ? steps : [post.idea || post.title]).slice(0, MAX_ILLUSTRATIONS);
  const key = suggestionKey(post);
  const shownBefore = new Set(illustrationsOf(saved, key).map((item) => item.photoId));
  const chosen: StockPhoto[] = [];
  try {
    const queries = await searchQueries(post, visuals, intro);
    // One search per distinct query (Unsplash allows 50 an hour in demo mode).
    const results = new Map<string, StockPhoto[]>();
    const search = async (query: string, english: boolean) => {
      const key = `${english}:${query.toLowerCase()}`;
      if (!results.has(key)) results.set(key, query ? await searchPhotos(query, english) : []);
      return results.get(key)!;
    };
    const used = new Set<string>();
    for (const { query, english } of queries) {
      // The visual's own words first, then the post's subject, so that every visual gets one.
      let photo = pickPhoto(await search(query, english), used, shownBefore);
      photo ??= pickPhoto(await search(post.title, false), used, shownBefore);
      if (!photo) throw new UnsplashError("Aucune photo trouvée pour ce post. Réessayez plus tard.");
      used.add(photo.photoId);
      chosen.push(photo);
    }
  } catch (error) {
    if (!(error instanceof UnsplashError)) console.error("[illustrations]", error);
    const message = error instanceof UnsplashError ? error.message : "Les photos n’ont pas pu être trouvées. Réessayez dans un instant.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
  await Promise.all(chosen.map((photo) => trackDownload(photo.downloadLocation)));
  const pictures: PlanIllustration[] = chosen.map(({ photoId, src, url, photographer, photographerUrl }) => ({ photoId, src, url, photographer, photographerUrl }));
  const plan = setIllustrations(accountId, key, pictures);
  if (!plan) return NextResponse.json({ error: "Ce post ne fait plus partie du planning." }, { status: 404 });
  return NextResponse.json({ key, illustrations: pictures });
}
