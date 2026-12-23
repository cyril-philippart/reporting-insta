import { NextResponse } from "next/server";
import { isReviewerAccount } from "@/lib/accounts/store";
import { requireAdmin } from "@/lib/auth/access";
import { postProblems } from "@/lib/calendar/rules";
import {
  deletePlannedPost,
  getMedia,
  getPlannedPost,
  listPlannedPosts,
  POST_FORMATS,
  POST_STATUSES,
  reschedulePlannedPost,
  savePlannedPost,
  type PostInput,
} from "@/lib/calendar/store";

const badRequest = (error: string) => NextResponse.json({ error }, { status: 400 });

function isInstant(value: unknown): value is string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

/** Reads and checks a post sent by the editor; returns the input or an error message. */
function readPost(body: Record<string, unknown>): PostInput | string {
  const accountId = String(body.accountId ?? "");
  if (isReviewerAccount(accountId) === null) return "Compte introuvable.";
  const format = body.format as PostInput["format"];
  if (!POST_FORMATS.includes(format)) return "Format inconnu.";
  const status = body.status as PostInput["status"];
  if (!POST_STATUSES.includes(status)) return "Statut inconnu.";
  if (!isInstant(body.scheduledAt)) return "Date de publication invalide.";
  const mediaIds = Array.isArray(body.mediaIds) ? body.mediaIds.map(String) : [];
  const input: PostInput = {
    accountId,
    format,
    status,
    caption: String(body.caption ?? "").slice(0, 5000),
    hashtags: String(body.hashtags ?? "").slice(0, 2000),
    notes: String(body.notes ?? "").slice(0, 4000),
    scheduledAt: new Date(body.scheduledAt).toISOString(),
    mediaIds,
  };
  // A draft may be incomplete; anything shown to the client must be publishable as it is.
  if (status !== "draft") {
    const media = mediaIds.map((id) => getMedia(id)).filter((item) => item !== null);
    const problems = postProblems({ ...input, media });
    if (problems.length) return `${problems.join(" ")} Enregistrez-le comme brouillon en attendant.`;
  }
  return input;
}

/** GET ?from=…&to=…[&accountId=…] — posts planned in the period (ISO instants). */
export async function GET(request: Request) {
  const access = await requireAdmin();
  if (access.response) return access.response;
  const params = new URL(request.url).searchParams;
  const from = params.get("from");
  const to = params.get("to");
  if (!isInstant(from) || !isInstant(to)) return badRequest("Période invalide.");
  return NextResponse.json(listPlannedPosts(new Date(from).toISOString(), new Date(to).toISOString(), params.get("accountId") ?? undefined));
}

/** Creates a post. */
export async function POST(request: Request) {
  const access = await requireAdmin();
  if (access.response) return access.response;
  const input = readPost(await request.json().catch(() => ({})));
  if (typeof input === "string") return badRequest(input);
  try {
    return NextResponse.json(savePlannedPost(input));
  } catch (error) {
    return badRequest(error instanceof Error ? error.message : "Enregistrement impossible.");
  }
}

/** Updates a post: everything ({ id, …post }) or only its date ({ id, scheduledAt }). */
export async function PATCH(request: Request) {
  const access = await requireAdmin();
  if (access.response) return access.response;
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const id = String(body.id ?? "");
  if (!getPlannedPost(id)) return NextResponse.json({ error: "Post introuvable." }, { status: 404 });
  if (Object.keys(body).every((key) => key === "id" || key === "scheduledAt")) {
    if (!isInstant(body.scheduledAt)) return badRequest("Date de publication invalide.");
    return NextResponse.json(reschedulePlannedPost(id, new Date(body.scheduledAt).toISOString()));
  }
  const input = readPost(body);
  if (typeof input === "string") return badRequest(input);
  try {
    return NextResponse.json(savePlannedPost(input, id));
  } catch (error) {
    return badRequest(error instanceof Error ? error.message : "Enregistrement impossible.");
  }
}

/** Deletes a post and its files. */
export async function DELETE(request: Request) {
  const access = await requireAdmin();
  if (access.response) return access.response;
  const { id } = (await request.json().catch(() => ({}))) as { id?: string };
  deletePlannedPost(String(id ?? ""));
  return NextResponse.json({ ok: true });
}
