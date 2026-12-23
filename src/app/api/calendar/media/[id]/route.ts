import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { requireAdmin } from "@/lib/auth/access";
import { getMedia, mediaPath } from "@/lib/calendar/store";

/**
 * A planned post's picture or video, for the agency. Byte ranges are supported so videos can be
 * played and skipped through in the browser.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const access = await requireAdmin();
  if (access.response) return access.response;
  const media = getMedia((await params).id);
  if (!media) return new Response("Introuvable", { status: 404 });
  const path = mediaPath(media);
  const size = await stat(path).then((info) => info.size, () => null);
  if (size === null) return new Response("Introuvable", { status: 404 });

  const headers: Record<string, string> = {
    "Content-Type": media.mime,
    "Accept-Ranges": "bytes",
    // Files never change: a new upload gets a new id.
    "Cache-Control": "private, max-age=31536000, immutable",
  };
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "");
  if (range && (range[1] || range[2])) {
    const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start > end || start >= size)
      return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    const stream = Readable.toWeb(createReadStream(path, { start, end })) as ReadableStream;
    return new Response(stream, {
      status: 206,
      headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1) },
    });
  }
  const stream = Readable.toWeb(createReadStream(path)) as ReadableStream;
  return new Response(stream, { headers: { ...headers, "Content-Length": String(size) } });
}
