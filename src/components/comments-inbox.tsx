"use client";
/* eslint-disable @next/next/no-img-element -- Meta returns short-lived CDN URLs that cannot use stable Next image hosts. */

import { useCallback, useEffect, useMemo, useState } from "react";
import { CircleAlert, ExternalLink, EyeOff, Eye, Heart, ImageOff, LoaderCircle, MessageCircle, RefreshCw, Reply, Send, Trash2, X } from "lucide-react";
import { apiFetch } from "./api-fetch";
import { ago } from "./alert-card";
import type { ManagedAccount } from "./app-shell";
import { DictateButton, DictationStatus, LISTENING_FIELD, useDictation } from "./dictation";
import { FORMAT_COLORS } from "./format-style";
import { ConfirmDialog } from "./plan-board";
import { isNew, isUnanswered, latestTimestamp, REPLY_MAX_LENGTH, type CommentInbox, type InboxComment, type InboxPost } from "@/lib/comments/types";

type Loaded = { inbox: CommentInbox; seenAt: string | null; unread: number };
type Filter = "all" | "new" | "unanswered" | "hidden";
type Pending = { id: string; kind: "reply" | "hide" | "unhide" | "delete" } | null;

const postDate = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Paris" });
const fullDate = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Paris" });

/** Initial-letter avatar, one stable color per username. */
const AVATAR_COLORS = ["bg-[#e8f1fb] text-[#1f6fae]", "bg-[#fdeef4] text-[#b02a5b]", "bg-[#eef7ee] text-[#2f7a3d]", "bg-[#f3eefc] text-[#6b3fb3]", "bg-[#fff3e5] text-[#a35a00]"];
function avatarColor(username: string) {
  let hash = 0;
  for (const char of username) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

/** The comments of the account's latest posts: read, reply, hide or delete, without opening Instagram. */
export function CommentsInbox({ account }: { account: ManagedAccount }) {
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<{ message: string; permission: boolean } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [now, setNow] = useState<number | null>(null);
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending>(null);
  const [actionError, setActionError] = useState<{ id: string; message: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<InboxComment | null>(null);

  const load = useCallback(
    async (fresh: boolean) => {
      setRefreshing(true);
      try {
        const response = await apiFetch(`/api/comments?accountId=${encodeURIComponent(account.id)}${fresh ? "&fresh=1" : ""}`);
        const payload = await response.json();
        if (!response.ok) {
          setError({ message: payload.error ?? "Les commentaires n’ont pas pu être chargés.", permission: payload.code === "permission" });
          return null;
        }
        setError(null);
        // "New" badges stay for this visit: the seen date kept is the one from the first load.
        setData((current) => ({ ...payload, seenAt: current ? current.seenAt : payload.seenAt }));
        setNow(Date.now());
        return payload as Loaded;
      } catch {
        setError({ message: "Connexion impossible. Vérifiez votre réseau, puis réessayez.", permission: false });
        return null;
      } finally {
        setRefreshing(false);
      }
    },
    [account.id],
  );

  // First load, then the comments shown count as seen.
  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const loaded = await load(false);
      const latest = loaded && latestTimestamp(loaded.inbox);
      if (!cancelled && latest && (!loaded.seenAt || latest > loaded.seenAt))
        void apiFetch("/api/comments", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accountId: account.id, action: "seen", seenAt: latest }) });
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [account.id, load]);

  async function act(comment: InboxComment, kind: NonNullable<Pending>["kind"], message?: string) {
    setPending({ id: comment.id, kind });
    setActionError(null);
    try {
      const response = await apiFetch("/api/comments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountId: account.id, action: kind, commentId: comment.id, message }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setActionError({ id: comment.id, message: payload.error ?? "L’action n’a pas abouti." });
        return false;
      }
      if (kind === "reply") setReplyTo(null);
      await load(true);
      return true;
    } catch {
      setActionError({ id: comment.id, message: "Connexion impossible. Réessayez." });
      return false;
    } finally {
      setPending(null);
    }
  }

  const counts = useMemo(() => {
    const comments = data?.inbox.posts.flatMap((post) => post.comments) ?? [];
    const all = comments.flatMap((comment) => [comment, ...comment.replies]);
    return {
      all: comments.filter((comment) => !comment.own).length,
      new: data ? all.filter((comment) => isNew(comment, data.seenAt, data.inbox.fetchedAt)).length : 0,
      unanswered: comments.filter(isUnanswered).length,
      hidden: all.filter((comment) => comment.hidden).length,
    };
  }, [data]);

  const visiblePosts = useMemo(() => {
    if (!data) return [];
    const keep = (comment: InboxComment) => {
      if (filter === "new") return [comment, ...comment.replies].some((item) => isNew(item, data.seenAt, data.inbox.fetchedAt));
      if (filter === "unanswered") return isUnanswered(comment);
      if (filter === "hidden") return [comment, ...comment.replies].some((item) => item.hidden);
      return true;
    };
    return data.inbox.posts.map((post) => ({ ...post, comments: post.comments.filter(keep) })).filter((post) => post.comments.length > 0);
  }, [data, filter]);

  const filters: Array<{ key: Filter; label: string; count: number }> = [
    { key: "all", label: "Tous", count: counts.all },
    { key: "new", label: "Nouveaux", count: counts.new },
    { key: "unanswered", label: "Sans réponse", count: counts.unanswered },
    { key: "hidden", label: "Masqués", count: counts.hidden },
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Commentaires</h2>
          <p className="mt-0.5 text-sm text-[#687386]">
            Les commentaires des dernières publications de @{account.username}. Répondre, masquer ou supprimer agit directement sur Instagram.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load(true)}
          disabled={refreshing}
          className="inline-flex h-9 items-center gap-1.5 border border-[#cfd5dd] bg-white px-3 text-sm font-semibold text-[#172033] hover:bg-[#f5f7f9] disabled:opacity-60"
        >
          <RefreshCw size={15} className={refreshing ? "animate-spin" : ""} />
          Actualiser
        </button>
      </div>

      {error && !data && (
        <div className={`flex gap-3 border px-4 py-4 text-sm ${error.permission ? "border-[#cfe0f0] bg-[#f3f8fd] text-[#24405c]" : "border-[#f1c6c0] bg-[#fdf1ee] text-[#8a2c1d]"}`}>
          <CircleAlert size={18} className="mt-0.5 shrink-0" />
          <div>
            <b>{error.permission ? "Commentaires pas encore disponibles pour ce compte" : "Chargement impossible"}</b>
            <p className="mt-1">{error.message}</p>
          </div>
        </div>
      )}
      {error && data && <p className="text-sm text-[#a82c35]">{error.message}</p>}

      {!data && !error && (
        <div className="grid min-h-[260px] place-items-center text-sm text-[#687386]">
          <span className="flex items-center gap-2">
            <LoaderCircle size={18} className="animate-spin text-[#238bd0]" />
            Lecture des commentaires sur Instagram…
          </span>
        </div>
      )}

      {data && (
        <>
          <div role="tablist" aria-label="Filtrer les commentaires" className="flex flex-wrap gap-2">
            {filters.map((item) => (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={filter === item.key}
                onClick={() => setFilter(item.key)}
                className={`inline-flex h-9 items-center gap-2 rounded-full border px-3.5 text-sm font-semibold ${
                  filter === item.key ? "border-[#172033] bg-[#172033] text-white" : "border-[#cfd5dd] bg-white text-[#3a4559] hover:bg-[#f5f7f9]"
                }`}
              >
                {item.label}
                <span className={`min-w-5 rounded-full px-1.5 text-xs ${filter === item.key ? "bg-white/20" : item.key === "new" && item.count ? "bg-[#d6336c] text-white" : "bg-[#eef1f5] text-[#536074]"}`}>
                  {item.count}
                </span>
              </button>
            ))}
          </div>

          {visiblePosts.length === 0 ? (
            <div className="flex items-center gap-3 border border-[#dfe3e8] bg-white px-4 py-5 text-sm text-[#5b6472]">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#eef1f5] text-[#687386]">
                <MessageCircle size={18} />
              </span>
              {filter === "all"
                ? "Aucun commentaire sur les dernières publications."
                : filter === "new"
                  ? "Aucun nouveau commentaire depuis votre dernière visite."
                  : filter === "unanswered"
                    ? "Vous avez répondu à tous les commentaires. 👏"
                    : "Aucun commentaire masqué."}
            </div>
          ) : (
            <ul className="flex flex-col gap-4">
              {visiblePosts.map((post) => (
                <PostThreads
                  key={post.id}
                  post={post}
                  now={now ?? Date.parse(data.inbox.fetchedAt)}
                  seenAt={data.seenAt}
                  fetchedAt={data.inbox.fetchedAt}
                  replyTo={replyTo}
                  pending={pending}
                  actionError={actionError}
                  onReply={(comment) => {
                    setActionError(null);
                    setReplyTo(replyTo === comment.id ? null : comment.id);
                  }}
                  onSend={(comment, message) => act(comment, "reply", message)}
                  onHide={(comment) => void act(comment, comment.hidden ? "unhide" : "hide")}
                  onDelete={(comment) => setConfirmDelete(comment)}
                />
              ))}
            </ul>
          )}
        </>
      )}

      {confirmDelete && (
        <ConfirmDialog
          title="Supprimer ce commentaire ?"
          confirmLabel="Supprimer"
          onCancel={() => setConfirmDelete(null)}
          onConfirm={() => {
            const comment = confirmDelete;
            setConfirmDelete(null);
            void act(comment, "delete");
          }}
        >
          {confirmDelete.own ? "Votre réponse" : `Le commentaire de @${confirmDelete.username}`} sera supprimé d’Instagram{confirmDelete.replies.length ? ", avec ses réponses" : ""}. C’est définitif. Pour le cacher sans le supprimer, utilisez plutôt « Masquer ».
        </ConfirmDialog>
      )}
    </div>
  );
}

type ThreadProps = {
  post: InboxPost;
  now: number;
  seenAt: string | null;
  fetchedAt: string;
  replyTo: string | null;
  pending: Pending;
  actionError: { id: string; message: string } | null;
  onReply: (comment: InboxComment) => void;
  onSend: (comment: InboxComment, message: string) => Promise<boolean>;
  onHide: (comment: InboxComment) => void;
  onDelete: (comment: InboxComment) => void;
};

function PostThreads({ post, ...props }: ThreadProps) {
  const format = FORMAT_COLORS[post.type];
  return (
    <li className="grid border border-[#dfe3e8] bg-white md:grid-cols-[220px_1fr]">
      <a href={post.permalink} target="_blank" rel="noreferrer" className="group flex gap-3 border-b border-[#eef1f5] p-3 md:flex-col md:border-b-0 md:border-r">
        <PostImage src={post.imageUrl} />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#7a8494]">
            <span className={`size-2 rounded-full ${format.dot}`} aria-hidden />
            {post.type} · <span className="normal-case tracking-normal">{postDate.format(new Date(post.publishedAt))}</span>
          </p>
          <p className="mt-1 line-clamp-2 text-sm text-[#3a4559] md:line-clamp-3">{post.caption || "Sans légende"}</p>
          <p className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-[#238bd0] group-hover:underline">
            Voir sur Instagram <ExternalLink size={12} />
          </p>
        </div>
      </a>
      <ul className="flex flex-col divide-y divide-[#eef1f5]">
        {post.comments.map((comment) => (
          <li key={comment.id} className="px-4 py-3">
            <CommentRow comment={comment} {...props} />
            {comment.replies.length > 0 && (
              <ul className="ml-11 mt-2 flex flex-col gap-2 border-l-2 border-[#eef1f5] pl-3">
                {comment.replies.map((reply) => (
                  <li key={reply.id}>
                    <CommentRow comment={reply} isReply {...props} />
                  </li>
                ))}
              </ul>
            )}
            {props.replyTo === comment.id && (
              <ReplyBox comment={comment} sending={props.pending?.id === comment.id && props.pending.kind === "reply"} onCancel={() => props.onReply(comment)} onSend={(message) => props.onSend(comment, message)} />
            )}
          </li>
        ))}
      </ul>
    </li>
  );
}

function CommentRow({ comment, isReply = false, now, seenAt, fetchedAt, replyTo, pending, actionError, onReply, onHide, onDelete }: Omit<ThreadProps, "post" | "onSend"> & { comment: InboxComment; isReply?: boolean }) {
  const fresh = isNew(comment, seenAt, fetchedAt);
  const busy = pending?.id === comment.id;
  const ACTION = "inline-flex h-7 items-center gap-1 px-1.5 text-xs font-semibold text-[#536074] hover:bg-[#f1f3f5] hover:text-[#172033] disabled:opacity-50";
  return (
    <div className="flex gap-3">
      <span className={`grid shrink-0 place-items-center rounded-full font-bold uppercase ${isReply ? "size-7 text-xs" : "size-8 text-sm"} ${comment.own ? "bg-[#172033] text-white" : avatarColor(comment.username)}`} aria-hidden>
        {(comment.username || "?").slice(0, 1)}
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
          <b className="text-[#172033]">@{comment.username || "compte inconnu"}</b>
          {comment.own && <span className="rounded-full bg-[#172033] px-1.5 text-[10px] font-bold uppercase tracking-wide text-white">Vous</span>}
          {fresh && <span className="rounded-full bg-[#d6336c] px-1.5 text-[10px] font-bold uppercase tracking-wide text-white">Nouveau</span>}
          {comment.hidden && <span className="rounded-full bg-[#eef1f5] px-1.5 text-[10px] font-bold uppercase tracking-wide text-[#536074]">Masqué</span>}
          <time dateTime={comment.timestamp} title={fullDate.format(new Date(comment.timestamp))} className="text-xs text-[#7a8494]">
            {ago(comment.timestamp, now)}
          </time>
        </p>
        <p className={`mt-0.5 whitespace-pre-wrap break-words text-sm leading-relaxed ${comment.hidden ? "text-[#9aa3b2]" : "text-[#26303f]"}`}>{comment.text}</p>
        <div className="-ml-1.5 mt-1 flex flex-wrap items-center gap-1">
          {comment.likeCount ? (
            <span className="inline-flex h-7 items-center gap-1 px-1.5 text-xs text-[#7a8494]">
              <Heart size={13} /> {comment.likeCount}
            </span>
          ) : null}
          {/* Instagram only takes replies to a comment, not to a reply. */}
          {!isReply && (
            <button type="button" onClick={() => onReply(comment)} disabled={busy} aria-expanded={replyTo === comment.id} className={ACTION}>
              <Reply size={13} /> Répondre
            </button>
          )}
          {!comment.own && (
            <button type="button" onClick={() => onHide(comment)} disabled={busy} title={comment.hidden ? "Le rendre à nouveau visible de tous" : "Seuls son auteur et vous le verrez encore"} className={ACTION}>
              {busy && (pending.kind === "hide" || pending.kind === "unhide") ? <LoaderCircle size={13} className="animate-spin" /> : comment.hidden ? <Eye size={13} /> : <EyeOff size={13} />}
              {comment.hidden ? "Afficher" : "Masquer"}
            </button>
          )}
          <button type="button" onClick={() => onDelete(comment)} disabled={busy} className={`${ACTION} hover:!bg-[#fdf1ee] hover:!text-[#b3412b]`}>
            {busy && pending.kind === "delete" ? <LoaderCircle size={13} className="animate-spin" /> : <Trash2 size={13} />}
            Supprimer
          </button>
        </div>
        {actionError?.id === comment.id && (
          <p className="mt-1 flex gap-1.5 text-sm text-[#a82c35]">
            <CircleAlert size={14} className="mt-0.5 shrink-0" />
            {actionError.message}
          </p>
        )}
      </div>
    </div>
  );
}

function ReplyBox({ comment, sending, onCancel, onSend }: { comment: InboxComment; sending: boolean; onCancel: () => void; onSend: (message: string) => Promise<boolean> }) {
  const [text, setText] = useState(`@${comment.username} `);
  const dictation = useDictation(setText);
  const ready = text.replace(`@${comment.username}`, "").trim().length > 0;

  async function send() {
    dictation.stop();
    if (ready && (await onSend(text.trim()))) setText("");
  }

  return (
    <div className="ml-11 mt-2.5">
      <textarea
        value={dictation.shown(text)}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) void send();
        }}
        readOnly={dictation.listening || sending}
        autoFocus
        rows={3}
        maxLength={REPLY_MAX_LENGTH}
        aria-label={`Réponse à @${comment.username}`}
        placeholder="Votre réponse…"
        className={`w-full resize-y rounded-[6px] border px-3 py-2 text-sm outline-none placeholder:text-[#9aa3b2] focus:border-[#238bd0] ${dictation.listening ? LISTENING_FIELD : "border-[#cfd5dd] bg-white"}`}
      />
      <DictationStatus dictation={dictation} />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <DictateButton dictation={dictation} disabled={sending} />
        <button
          type="button"
          onClick={() => void send()}
          disabled={sending || !ready || dictation.listening}
          className="inline-flex h-9 items-center gap-1.5 bg-[#172033] px-3.5 text-sm font-semibold text-white hover:bg-[#273550] disabled:opacity-50"
        >
          {sending ? <LoaderCircle size={15} className="animate-spin" /> : <Send size={15} />}
          {sending ? "Envoi…" : "Publier la réponse"}
        </button>
        <button type="button" onClick={onCancel} disabled={sending} className="inline-flex h-9 items-center gap-1 px-2 text-sm font-semibold text-[#536074] hover:bg-[#f1f3f5]">
          <X size={15} /> Annuler
        </button>
      </div>
    </div>
  );
}

function PostImage({ src }: { src: string | null }) {
  const [failed, setFailed] = useState(false);
  const box = "size-16 shrink-0 md:aspect-square md:size-auto md:w-full";
  if (!src || failed)
    return (
      <div className={`grid place-items-center bg-[#eef1f5] text-[#a3abb8] ${box}`}>
        <ImageOff size={20} />
      </div>
    );
  return <img src={src} alt="" onError={() => setFailed(true)} className={`bg-[#eef1f5] object-cover ${box}`} />;
}
