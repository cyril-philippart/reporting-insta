"use client";
/* eslint-disable @next/next/no-img-element -- previews of files uploaded to the app (local blob: URLs while uploading), served behind the session. */

import { useState } from "react";
import { Bookmark, ChevronLeft, ChevronRight, Heart, ImageOff, MessageCircle, MoreHorizontal, Music2, Send } from "lucide-react";
import type { PostFormat } from "@/lib/calendar/types";

export type PreviewMedia = { key: string; kind: "image" | "video"; url: string };

const INSTAGRAM_FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

/**
 * How the post will look on Instagram: in the feed for a photo or a carousel (shown between
 * 4:5 and 1.91:1, like Instagram crops it), full screen for a reel.
 */
export function InstagramPreview({ username, format, media, caption }: { username: string; format: PostFormat; media: PreviewMedia[]; caption: string }) {
  if (format === "Reel") return <ReelPreview username={username} media={media[0]} caption={caption} />;
  if (format === "Story") return <StoryPreview username={username} media={media[0]} text={caption} />;
  return (
    <div className="w-full max-w-[360px] overflow-hidden rounded-[8px] border border-[#dbdbdb] bg-white text-[#0c1014]" style={{ fontFamily: INSTAGRAM_FONT }}>
      <div className="flex items-center gap-2.5 px-3 py-2.5">
        <Avatar username={username} />
        <b className="flex-1 truncate text-sm">{username}</b>
        <MoreHorizontal size={20} aria-hidden />
      </div>
      <Slides media={media} />
      <div className="flex items-center gap-4 px-3 pb-1 pt-3">
        <Heart size={24} strokeWidth={1.8} aria-hidden />
        <MessageCircle size={24} strokeWidth={1.8} aria-hidden />
        <Send size={24} strokeWidth={1.8} aria-hidden />
        <Bookmark size={24} strokeWidth={1.8} className="ml-auto" aria-hidden />
      </div>
      <Caption username={username} text={caption} className="px-3 pb-3 pt-1.5" />
    </div>
  );
}

function Avatar({ username, light }: { username: string; light?: boolean }) {
  return (
    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[conic-gradient(#feda75,#fa7e1e,#d62976,#962fbf,#4f5bd5,#feda75)] p-[2px]">
      <span className={`grid size-full place-items-center rounded-full border-2 text-xs font-bold uppercase ${light ? "border-black bg-[#262626] text-white" : "border-white bg-[#efefef]"}`}>
        {username.slice(0, 1)}
      </span>
    </span>
  );
}

/** Caption cut after two lines with "plus", hashtags in Instagram's link blue. */
function Caption({ username, text, className, light }: { username: string; text: string; className: string; light?: boolean }) {
  const [open, setOpen] = useState(false);
  if (!text) return <p className={`${className} text-sm ${light ? "text-white/70" : "text-[#737373]"}`}>Aucune légende</p>;
  const parts = text.split(/(#[\p{L}\p{N}_]+)/u);
  return (
    <div className={className}>
      <p className={`whitespace-pre-line break-words text-sm leading-[18px] ${open ? "" : "line-clamp-2"}`}>
        <b className="mr-1">{username}</b>
        {parts.map((part, index) =>
          part.startsWith("#") ? (
            <span key={index} className={light ? "font-semibold" : "text-[#00376b]"}>
              {part}
            </span>
          ) : (
            part
          ),
        )}
      </p>
      {!open && text.length > 80 && (
        <button type="button" onClick={() => setOpen(true)} className={`text-sm ${light ? "text-white/80" : "text-[#737373]"}`}>
          plus
        </button>
      )}
    </div>
  );
}

function Slides({ media }: { media: PreviewMedia[] }) {
  const [index, setIndex] = useState(0);
  const [ratio, setRatio] = useState(1);
  const current = media[Math.min(index, media.length - 1)];
  // Instagram keeps the first item's shape for the whole carousel, between 4:5 and 1.91:1.
  const remember = (width: number, height: number) => {
    if (width && height && current === media[0]) setRatio(Math.min(1.91, Math.max(0.8, width / height)));
  };
  if (!current)
    return (
      <div className="grid aspect-[4/5] place-items-center bg-[#efefef] text-[#a8a8a8]">
        <div className="grid justify-items-center gap-2 text-sm">
          <ImageOff size={28} aria-hidden />
          Aucun visuel
        </div>
      </div>
    );
  return (
    <div className="relative bg-black" style={{ aspectRatio: ratio }}>
      {current.kind === "image" ? (
        <img src={current.url} alt="" className="size-full object-cover" onLoad={(event) => remember(event.currentTarget.naturalWidth, event.currentTarget.naturalHeight)} />
      ) : (
        <video
          src={current.url}
          className="size-full object-cover"
          muted
          loop
          autoPlay
          playsInline
          onLoadedMetadata={(event) => remember(event.currentTarget.videoWidth, event.currentTarget.videoHeight)}
        />
      )}
      {media.length > 1 && (
        <>
          <span className="absolute right-3 top-3 rounded-full bg-black/70 px-2 py-0.5 text-xs font-semibold text-white">
            {index + 1}/{media.length}
          </span>
          {index > 0 && (
            <button type="button" aria-label="Visuel précédent" onClick={() => setIndex(index - 1)} className="absolute left-2 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-full bg-white/85 text-black shadow">
              <ChevronLeft size={18} />
            </button>
          )}
          {index < media.length - 1 && (
            <button type="button" aria-label="Visuel suivant" onClick={() => setIndex(index + 1)} className="absolute right-2 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-full bg-white/85 text-black shadow">
              <ChevronRight size={18} />
            </button>
          )}
          <span className="absolute -bottom-4 left-1/2 flex -translate-x-1/2 gap-1">
            {media.map((item, dot) => (
              <span key={item.key} className={`size-1.5 rounded-full ${dot === index ? "bg-[#0095f6]" : "bg-[#a8a8a8]"}`} />
            ))}
          </span>
        </>
      )}
    </div>
  );
}

/** A story: full screen, the text written on the picture, no caption. */
function StoryPreview({ username, media, text }: { username: string; media?: PreviewMedia; text: string }) {
  return (
    <div className="relative aspect-[9/16] w-full max-w-[300px] overflow-hidden rounded-[8px] bg-[#262626] text-white" style={{ fontFamily: INSTAGRAM_FONT }}>
      {media?.kind === "video" ? (
        <video src={media.url} className="size-full object-cover" muted loop autoPlay playsInline />
      ) : media ? (
        <img src={media.url} alt="" className="size-full object-cover" />
      ) : (
        <div className="grid size-full place-items-center text-sm text-white/60">
          <div className="grid justify-items-center gap-2">
            <ImageOff size={28} aria-hidden />
            Aucun visuel
          </div>
        </div>
      )}
      <div className="absolute inset-x-0 top-0 bg-gradient-to-b from-black/50 to-transparent px-2.5 pb-8 pt-2">
        <div className="h-0.5 rounded-full bg-white/80" />
        <div className="mt-2.5 flex items-center gap-2">
          <Avatar username={username} light />
          <b className="truncate text-sm">{username}</b>
          <span className="text-xs text-white/70">2 h</span>
        </div>
      </div>
      {text.trim() && (
        <p className="absolute inset-x-6 top-1/2 -translate-y-1/2 whitespace-pre-line rounded-[6px] bg-black/55 px-3 py-2 text-center text-sm font-semibold leading-snug">{text.trim()}</p>
      )}
    </div>
  );
}

function ReelPreview({ username, media, caption }: { username: string; media?: PreviewMedia; caption: string }) {
  return (
    <div className="relative aspect-[9/16] w-full max-w-[300px] overflow-hidden rounded-[8px] bg-black text-white" style={{ fontFamily: INSTAGRAM_FONT }}>
      {media?.kind === "video" ? (
        <video src={media.url} className="size-full object-cover" muted loop autoPlay playsInline />
      ) : (
        <div className="grid size-full place-items-center text-sm text-white/60">
          <div className="grid justify-items-center gap-2">
            <ImageOff size={28} aria-hidden />
            Aucune vidéo
          </div>
        </div>
      )}
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent px-3 pb-3 pt-16">
        <div className="mb-2 flex items-center gap-2">
          <Avatar username={username} light />
          <b className="truncate text-sm">{username}</b>
        </div>
        <Caption username="" text={caption} light className="pr-10" />
        <p className="mt-2 flex items-center gap-1.5 text-xs">
          <Music2 size={12} aria-hidden />
          {username} · Son original
        </p>
      </div>
      <div className="absolute bottom-24 right-2.5 grid justify-items-center gap-5">
        <Heart size={26} strokeWidth={1.8} aria-hidden />
        <MessageCircle size={26} strokeWidth={1.8} aria-hidden />
        <Send size={26} strokeWidth={1.8} aria-hidden />
        <Bookmark size={26} strokeWidth={1.8} aria-hidden />
      </div>
    </div>
  );
}
