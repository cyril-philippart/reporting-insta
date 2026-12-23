import { randomUUID } from "node:crypto";
import { open, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/access";
import { maxBytes, mediaKind, sniffMime, VIDEO_MAX_BYTES } from "@/lib/calendar/rules";
import { addMedia, cleanOrphanMedia, mediaDirectory, mediaPath } from "@/lib/calendar/store";

const refuse = (error: string, status = 400) => NextResponse.json({ error }, { status });

/**
 * POST ?name=photo.jpg with the file as the raw body. The file is written to disk as it arrives
 * (a reel can weigh hundreds of megabytes), its type is checked from its first bytes, then it
 * waits in data/media until a post is saved with it.
 */
export async function POST(request: Request) {
  const access = await requireAdmin();
  if (access.response) return access.response;
  if (!request.body) return refuse("Fichier manquant.");
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > VIDEO_MAX_BYTES) return refuse("Fichier trop lourd : 300 Mo au maximum pour une vidéo.", 413);

  cleanOrphanMedia();
  const name = (new URL(request.url).searchParams.get("name") ?? "fichier").slice(0, 200);
  const temporary = join(mediaDirectory(), `upload-${randomUUID()}.part`);
  const file = await open(temporary, "w");
  let size = 0;
  let mime: string | null = null;
  let problem: string | null = null;
  try {
    const reader = request.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!mime) {
        mime = sniffMime(value);
        if (!mime || !mediaKind(mime)) {
          problem = "Format non pris en charge : photos JPEG ou PNG, vidéos MP4 ou MOV.";
          await reader.cancel();
          break;
        }
      }
      size += value.byteLength;
      if (size > maxBytes(mediaKind(mime)!)) {
        problem = mediaKind(mime) === "image" ? "Photo trop lourde : 8 Mo au maximum (limite d’Instagram)." : "Vidéo trop lourde : 300 Mo au maximum.";
        await reader.cancel();
        break;
      }
      await file.write(value);
    }
  } catch {
    problem = "L’envoi du fichier a été interrompu.";
  } finally {
    await file.close();
  }
  if (problem || !mime || !size) {
    await rm(temporary, { force: true });
    return refuse(problem ?? "Fichier vide.", problem?.includes("lourd") ? 413 : 400);
  }
  const media = addMedia({ kind: mediaKind(mime)!, mime, name, size });
  await rename(temporary, mediaPath(media));
  return NextResponse.json(media);
}
