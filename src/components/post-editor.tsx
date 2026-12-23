"use client";
/* eslint-disable @next/next/no-img-element -- previews of files uploaded to the app (local blob: URLs while uploading), served behind the session. */

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, CircleAlert, Film, ImagePlus, LoaderCircle, Trash2, X } from "lucide-react";
import { apiFetch, UNAUTHORIZED_EVENT } from "./api-fetch";
import type { ManagedAccount } from "./app-shell";
import { InstagramPreview, type PreviewMedia } from "./instagram-preview";
import { fromInputs, toInputs } from "@/lib/calendar/dates";
import {
  CAPTION_MAX,
  CAROUSEL_MAX,
  fullCaption,
  HASHTAGS_MAX,
  IMAGE_MAX_BYTES,
  IMAGE_TYPES,
  mediaKind,
  parseHashtags,
  postProblems,
  STATUS_LABELS,
  VIDEO_MAX_BYTES,
  VIDEO_TYPES,
} from "@/lib/calendar/rules";
import { POST_FORMATS, POST_STATUSES, type PlannedMedia, type PlannedPost, type PostFormat, type PostStatus } from "@/lib/calendar/types";

/** A media in the editor: uploaded (id) or still on its way (progress). */
type EditorMedia = { key: string; kind: "image" | "video"; url: string; id?: string; progress?: number; name: string };

export const mediaUrl = (id: string) => `/api/calendar/media/${encodeURIComponent(id)}`;

const FORMAT_HINTS: Record<PostFormat, string> = {
  Publication: "Une photo (JPEG ou PNG, 8 Mo max).",
  Carrousel: `De 2 à ${CAROUSEL_MAX} photos ou vidéos, dans l’ordre d’affichage.`,
  Reel: "Une vidéo verticale (MP4 ou MOV, 300 Mo max).",
  Story: "Une photo ou une vidéo verticale 9:16 (la vidéo est coupée à 60 secondes).",
};

function accepted(format: PostFormat) {
  return (format === "Publication" ? IMAGE_TYPES : format === "Reel" ? VIDEO_TYPES : [...IMAGE_TYPES, ...VIDEO_TYPES]).join(",");
}

/** Sends one file as the raw request body, with progress (fetch cannot report upload progress). */
function upload(file: File, onProgress: (percent: number) => void): Promise<PlannedMedia> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", `/api/calendar/media?${new URLSearchParams({ name: file.name })}`);
    request.upload.onprogress = (event) => event.lengthComputable && onProgress(Math.round((event.loaded / event.total) * 100));
    request.onload = () => {
      if (request.status === 401) window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
      let body: { error?: string } & Partial<PlannedMedia> = {};
      try {
        body = JSON.parse(request.responseText);
      } catch {
        /* Not JSON: generic message below. */
      }
      if (request.status >= 200 && request.status < 300 && body.id) resolve(body as PlannedMedia);
      else reject(new Error(body.error ?? "L’envoi du fichier a échoué."));
    };
    request.onerror = () => reject(new Error("L’envoi du fichier a échoué : vérifiez la connexion."));
    request.send(file);
  });
}

export type EditorTarget = { post: PlannedPost } | { date: string; accountId?: string };

/**
 * Creates or edits a planned post. Files are uploaded as soon as they are dropped; the post
 * itself is saved with "Enregistrer". Closed with the cross, "Annuler" or Escape (asks first if
 * something changed).
 */
export function PostEditor({
  target,
  accounts,
  lockedAccount,
  onClose,
  onSaved,
}: {
  target: EditorTarget;
  accounts: ManagedAccount[];
  /** Opened from an account's calendar: the post stays on that account. */
  lockedAccount: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const existing = "post" in target ? target.post : null;
  const initial = useMemo(() => {
    const when = existing ? toInputs(existing.scheduledAt) : { date: "date" in target ? target.date : "", time: "10:00" };
    return {
      accountId: existing?.accountId ?? ("accountId" in target ? target.accountId : undefined) ?? accounts[0]?.id ?? "",
      format: existing?.format ?? ("Publication" as PostFormat),
      caption: existing?.caption ?? "",
      hashtags: existing?.hashtags ?? "",
      notes: existing?.notes ?? "",
      date: when.date,
      time: when.time,
      status: existing?.status ?? ("draft" as PostStatus),
      media: (existing?.media ?? []).map((item): EditorMedia => ({ key: item.id, id: item.id, kind: item.kind, url: mediaUrl(item.id), name: item.name })),
    };
  }, [existing, target, accounts]);

  const [accountId, setAccountId] = useState(initial.accountId);
  const [format, setFormat] = useState(initial.format);
  const [media, setMedia] = useState<EditorMedia[]>(initial.media);
  const [caption, setCaption] = useState(initial.caption);
  const [hashtags, setHashtags] = useState(initial.hashtags);
  const [notes, setNotes] = useState(initial.notes);
  const [date, setDate] = useState(initial.date);
  const [time, setTime] = useState(initial.time);
  const [status, setStatus] = useState(initial.status);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [uploadError, setUploadError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const objectUrls = useRef<string[]>([]);

  const account = accounts.find((item) => item.id === accountId);
  const uploading = media.some((item) => !item.id);
  const tags = parseHashtags(hashtags);
  const text = fullCaption(caption, hashtags);
  const problems = postProblems({ format, caption, hashtags, media });
  const dirty =
    accountId !== initial.accountId ||
    format !== initial.format ||
    caption !== initial.caption ||
    hashtags !== initial.hashtags ||
    notes !== initial.notes ||
    date !== initial.date ||
    time !== initial.time ||
    status !== initial.status ||
    media.map((item) => item.key).join() !== initial.media.map((item) => item.key).join();

  useEffect(() => {
    const urls = objectUrls.current;
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  function close() {
    if (saving) return;
    if (dirty && !confirm("Fermer sans enregistrer ?\n\nLes modifications de ce post seront perdues.")) return;
    onClose();
  }

  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  });

  function addFiles(files: FileList | null) {
    setUploadError("");
    for (const file of Array.from(files ?? [])) {
      const kind = mediaKind(file.type);
      if (!kind || !accepted(format).split(",").includes(file.type)) {
        setUploadError(`${file.name} : ${FORMAT_HINTS[format]}`);
        continue;
      }
      if (file.size > (kind === "image" ? IMAGE_MAX_BYTES : VIDEO_MAX_BYTES)) {
        setUploadError(`${file.name} : fichier trop lourd (${kind === "image" ? "8 Mo" : "300 Mo"} au maximum).`);
        continue;
      }
      const key = crypto.randomUUID();
      const url = URL.createObjectURL(file);
      objectUrls.current.push(url);
      setMedia((current) => (format === "Carrousel" ? [...current, { key, kind, url, name: file.name, progress: 0 }] : [{ key, kind, url, name: file.name, progress: 0 }]));
      upload(file, (progress) => setMedia((current) => current.map((item) => (item.key === key ? { ...item, progress } : item))))
        .then((saved) => setMedia((current) => current.map((item) => (item.key === key ? { ...item, id: saved.id, progress: undefined } : item))))
        .catch((reason: Error) => {
          setMedia((current) => current.filter((item) => item.key !== key));
          setUploadError(`${file.name} : ${reason.message}`);
        });
    }
  }

  function move(index: number, step: -1 | 1) {
    setMedia((current) => {
      const next = [...current];
      [next[index], next[index + step]] = [next[index + step], next[index]];
      return next;
    });
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (uploading) return;
    setSaving(true);
    setError("");
    try {
      const body = {
        ...(existing ? { id: existing.id } : {}),
        accountId,
        format,
        caption,
        hashtags,
        notes,
        status,
        scheduledAt: fromInputs(date, time),
        mediaIds: media.map((item) => item.id),
      };
      const response = await apiFetch("/api/calendar", {
        method: existing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "Enregistrement impossible.");
      onSaved();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Enregistrement impossible.");
      setSaving(false);
    }
  }

  async function remove() {
    if (!existing || !confirm("Supprimer ce post ?\n\nSes visuels seront effacés du serveur.")) return;
    setSaving(true);
    await apiFetch("/api/calendar", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: existing.id }) });
    onSaved();
  }

  const previewMedia: PreviewMedia[] = media.map((item) => ({ key: item.key, kind: item.kind, url: item.url }));
  const blocked = status !== "draft" && problems.length > 0;

  return (
    // z-[60], not z-50: the global dialog style (globals.css) caps dialogs at 672 px and cuts what overflows;
    // this one is wider and scrolls with the page.
    <div className="fixed inset-0 z-[60] overflow-y-auto bg-[#101828]/50 p-0 backdrop-blur-[3px] sm:p-6">
      <div role="dialog" aria-modal="true" aria-labelledby="post-editor-title" className="mx-auto min-h-full w-full max-w-5xl bg-white shadow-[0_24px_70px_rgba(16,24,40,0.25)] sm:min-h-0 sm:rounded-[6px]">
        <div className="flex items-center justify-between border-b border-[#e5e9ef] px-5 py-4">
          <h2 id="post-editor-title" className="text-lg font-bold">
            {existing ? "Modifier le post" : "Nouveau post"}
          </h2>
          <button type="button" onClick={close} aria-label="Fermer" className="grid size-8 place-items-center text-[#687386] hover:bg-[#f1f3f5]">
            <X size={18} />
          </button>
        </div>
        <form onSubmit={save} className="grid gap-6 p-5 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="grid content-start gap-5">
            {!lockedAccount && (
              <Field label="Compte">
                <select value={accountId} onChange={(event) => setAccountId(event.target.value)} className={INPUT} required>
                  {accounts.map((item) => (
                    <option key={item.id} value={item.id}>
                      @{item.username}
                    </option>
                  ))}
                </select>
              </Field>
            )}

            <Field label="Format" group>
              <div className="grid grid-cols-2 border border-[#cfd5dd] sm:grid-cols-4">
                {POST_FORMATS.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setFormat(item)}
                    aria-pressed={format === item}
                    className={`h-10 text-sm font-semibold ${format === item ? "bg-[#172033] text-white" : "text-[#536074] hover:bg-[#f5f7f9]"}`}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </Field>

            <Field label={format === "Reel" ? "Vidéo" : "Visuels"} hint={FORMAT_HINTS[format]} group>
              <div
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault();
                  addFiles(event.dataTransfer.files);
                }}
                className="grid grid-cols-3 gap-2 border border-dashed border-[#cfd5dd] bg-[#f9fafb] p-2 sm:grid-cols-4"
              >
                {media.map((item, index) => (
                  <div key={item.key} className="group relative aspect-square overflow-hidden bg-[#eef1f5]">
                    {item.kind === "image" ? (
                      // Local preview while uploading, then the server's copy.
                      <img src={item.url} alt={item.name} className="size-full object-cover" />
                    ) : (
                      <video src={item.url} className="size-full object-cover" muted preload="metadata" />
                    )}
                    {item.kind === "video" && <Film size={14} className="absolute left-1.5 top-1.5 text-white drop-shadow" aria-hidden />}
                    {!item.id && (
                      <div className="absolute inset-0 grid place-items-center bg-black/45 text-xs font-semibold text-white">
                        <span className="flex items-center gap-1.5">
                          <LoaderCircle size={14} className="animate-spin" />
                          {item.progress ?? 0} %
                        </span>
                      </div>
                    )}
                    <button
                      type="button"
                      aria-label={`Retirer ${item.name}`}
                      onClick={() => setMedia((current) => current.filter((other) => other.key !== item.key))}
                      className="absolute right-1 top-1 grid size-6 place-items-center rounded-full bg-black/60 text-white hover:bg-black/80"
                    >
                      <X size={14} />
                    </button>
                    {media.length > 1 && (
                      <div className="absolute inset-x-1 bottom-1 flex justify-between">
                        <OrderButton label="Avancer" disabled={index === 0} onClick={() => move(index, -1)}>
                          <ChevronLeft size={14} />
                        </OrderButton>
                        <span className="rounded-full bg-black/60 px-1.5 text-[11px] font-semibold leading-6 text-white">{index + 1}</span>
                        <OrderButton label="Reculer" disabled={index === media.length - 1} onClick={() => move(index, 1)}>
                          <ChevronRight size={14} />
                        </OrderButton>
                      </div>
                    )}
                  </div>
                ))}
                {(format === "Carrousel" ? media.length < CAROUSEL_MAX : true) && (
                  <button
                    type="button"
                    onClick={() => fileInput.current?.click()}
                    className="grid aspect-square place-items-center border border-[#cfd5dd] bg-white text-center text-xs font-semibold text-[#536074] hover:border-[#238bd0] hover:text-[#238bd0]"
                  >
                    <span className="grid justify-items-center gap-1.5 px-2">
                      <ImagePlus size={20} />
                      {media.length && format !== "Carrousel" ? "Remplacer" : "Ajouter"}
                      <span className="hidden font-normal text-[#7a8494] sm:block">ou glisser ici</span>
                    </span>
                  </button>
                )}
              </div>
              <input
                ref={fileInput}
                type="file"
                accept={accepted(format)}
                multiple={format === "Carrousel"}
                className="hidden"
                onChange={(event) => {
                  addFiles(event.target.files);
                  event.target.value = "";
                }}
              />
              {uploadError && <p className="mt-2 text-sm text-[#a82c35]">{uploadError}</p>}
            </Field>

            {format === "Story" ? (
              <Field label="Texte sur la story" hint="À écrire sur le visuel (texte, sticker sondage ou question) : une story n’a pas de légende.">
                <textarea value={caption} onChange={(event) => setCaption(event.target.value)} rows={3} className={`${INPUT} h-auto py-2 leading-relaxed`} placeholder="Ex. : Nouveau ! Sondage : vous préférez A ou B ?" />
              </Field>
            ) : (
              <>
                <Field label="Légende" hint={`${text.length.toLocaleString("fr-FR")} / ${CAPTION_MAX.toLocaleString("fr-FR")} caractères, hashtags compris`}>
                  <textarea value={caption} onChange={(event) => setCaption(event.target.value)} rows={6} className={`${INPUT} h-auto py-2 leading-relaxed`} placeholder="Texte du post…" />
                </Field>

                <Field label="Hashtags" hint={`${tags.length} / ${HASHTAGS_MAX} · ajoutés après la légende`}>
                  <input value={hashtags} onChange={(event) => setHashtags(event.target.value)} className={INPUT} placeholder="#noel #boucherie #paris" />
                </Field>
              </>
            )}

            <Field label="Idée et consignes" hint="Interne à l’agence : jamais publié ni montré au client.">
              <textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={3} className={`${INPUT} h-auto py-2 leading-relaxed`} placeholder="Ce qu’il faut photographier ou filmer, le message, la raison du post…" />
            </Field>

            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Date">
                <input type="date" value={date} onChange={(event) => setDate(event.target.value)} className={INPUT} required />
              </Field>
              <Field label="Heure">
                <input type="time" value={time} onChange={(event) => setTime(event.target.value)} className={INPUT} required />
              </Field>
              <Field label="Statut">
                <select value={status} onChange={(event) => setStatus(event.target.value as PostStatus)} className={INPUT}>
                  {POST_STATUSES.map((item) => (
                    <option key={item} value={item}>
                      {STATUS_LABELS[item]}
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            {problems.length > 0 && (
              <div className={`flex gap-2 border px-3 py-2.5 text-sm ${blocked ? "border-[#f3c9bf] bg-[#fdf1ee] text-[#a82c35]" : "border-[#e5e9ef] bg-[#f9fafb] text-[#536074]"}`}>
                <CircleAlert size={16} className="mt-0.5 shrink-0" />
                <div>
                  {problems.map((problem) => (
                    <p key={problem}>{problem}</p>
                  ))}
                  {!blocked && <p className="mt-1 text-xs">Possible pour un brouillon ; à corriger avant de l’envoyer au client.</p>}
                </div>
              </div>
            )}
            {error && <p className="text-sm text-[#a82c35]">{error}</p>}

            <div className="flex flex-col-reverse gap-2 border-t border-[#e5e9ef] pt-4 sm:flex-row sm:items-center">
              {existing && (
                <button type="button" onClick={remove} disabled={saving} className="flex h-10 items-center justify-center gap-2 px-3 text-sm font-semibold text-[#a82c35] hover:bg-[#fdf1ee] disabled:opacity-50 sm:mr-auto">
                  <Trash2 size={16} />
                  Supprimer
                </button>
              )}
              <button type="button" onClick={close} disabled={saving} className="h-10 px-4 text-sm font-semibold text-[#536074] hover:bg-[#f1f3f5] disabled:opacity-50 sm:ml-auto">
                Annuler
              </button>
              <button
                disabled={saving || uploading || blocked || !accountId}
                className="flex h-10 items-center justify-center gap-2 bg-[#172033] px-5 text-sm font-semibold text-white hover:bg-[#273550] disabled:opacity-60"
              >
                {(saving || uploading) && <LoaderCircle size={16} className="animate-spin" />}
                {uploading ? "Envoi des fichiers…" : saving ? "Enregistrement…" : "Enregistrer"}
              </button>
            </div>
          </div>

          <div className="grid content-start justify-items-center gap-2 lg:sticky lg:top-4 lg:self-start">
            <p className="text-xs font-semibold uppercase text-[#687386]">Aperçu Instagram</p>
            <InstagramPreview username={account?.username ?? "compte"} format={format} media={previewMedia} caption={text} />
          </div>
        </form>
      </div>
    </div>
  );
}

const INPUT = "h-10 w-full border border-[#cfd5dd] bg-white px-3 text-sm font-normal normal-case text-[#172033] outline-none focus:border-[#238bd0]";

/** A label around one input; "group" for fields made of buttons (a label would click the first one). */
function Field({ label, hint, group, children }: { label: string; hint?: string; group?: boolean; children: React.ReactNode }) {
  const Tag = group ? "div" : "label";
  return (
    <Tag className="block text-xs font-semibold uppercase text-[#687386]" {...(group ? { role: "group", "aria-label": label } : {})}>
      {label}
      <span className="mt-2 block">{children}</span>
      {hint && <span className="mt-1.5 block text-xs font-normal normal-case text-[#7a8494]">{hint}</span>}
    </Tag>
  );
}

function OrderButton({ label, disabled, onClick, children }: { label: string; disabled: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="grid size-6 place-items-center rounded-full bg-black/60 text-white hover:bg-black/80 disabled:invisible"
    >
      {children}
    </button>
  );
}
