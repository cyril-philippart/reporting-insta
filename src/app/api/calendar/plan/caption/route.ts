import { NextResponse } from "next/server";
import { listAccounts } from "@/lib/accounts/store";
import { bestCaptions, generateCaption } from "@/lib/ai/caption";
import { parseProvider } from "@/lib/ai/provider";
import { requireAdmin } from "@/lib/auth/access";
import { suggestionKey } from "@/lib/calendar/plan-keys";
import { getSavedPlan, setCaption } from "@/lib/calendar/plans";
import { getPostHistory } from "@/lib/instagram/client";

/**
 * POST { accountId, key, instruction, onlyHashtags?, provider?, model? } — rewrites the caption (or only its hashtags) of one suggestion of the saved
 * plan from what the agency wrote or dictated, in the voice of the account's best captions.
 */
export async function POST(request: Request) {
  const access = await requireAdmin();
  if (access.response) return access.response;
  const body = (await request.json().catch(() => ({}))) as { accountId?: string; key?: string; instruction?: string; onlyHashtags?: boolean; provider?: string; model?: string };
  const account = listAccounts().find((item) => item.id === body.accountId);
  const post = account ? getSavedPlan(account.id)?.plan.posts.find((item) => suggestionKey(item) === body.key) : undefined;
  if (!account || !post) return NextResponse.json({ error: "Ce post ne fait plus partie du planning." }, { status: 404 });
  const instruction = String(body.instruction ?? "").trim().slice(0, 3000);
  const onlyHashtags = body.onlyHashtags === true;
  if (!instruction && !onlyHashtags) return NextResponse.json({ error: "Écrivez ou dictez ce que la légende doit dire." }, { status: 400 });

  // The account's best captions, as models of its voice (the caption is still written without them).
  const styleExamples = await getPostHistory(account.id, 50)
    .then((history) => bestCaptions(history.posts))
    .catch(() => []);
  try {
    const { caption, hashtags } = await generateCaption({ username: account.username, post, instruction, styleExamples, onlyHashtags, provider: parseProvider(body.provider), model: body.model });
    const updated = setCaption(account.id, suggestionKey(post), caption, hashtags);
    if (!updated) return NextResponse.json({ error: "Ce post ne fait plus partie du planning." }, { status: 404 });
    return NextResponse.json({ key: suggestionKey(post), caption, hashtags });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "La légende n’a pas pu être écrite." }, { status: 502 });
  }
}
