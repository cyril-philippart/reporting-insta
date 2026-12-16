"use client";
/* eslint-disable @next/next/no-img-element -- Meta returns short-lived CDN URLs that cannot use stable Next image hosts. */

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, CalendarClock, ExternalLink, KeyRound, TrendingDown, TrendingUp, TriangleAlert, X } from "lucide-react";

export type Tone = "critical" | "warning" | "positive";
export type Kind = "post_top" | "post_low" | "inactive" | "visibility" | "technical";

export type Alert = {
  key: string;
  accountId: string;
  username: string;
  kind: Kind;
  tone: Tone;
  title: string;
  detail: string;
  url: string | null;
  imageUrl: string | null;
  createdAt: string;
};

export const TONE_STYLE: Record<Tone, { border: string; icon: string; dot: string }> = {
  critical: { border: "#d4553c", icon: "bg-[#fdecea] text-[#b3412b]", dot: "#d4553c" },
  warning: { border: "#e0a030", icon: "bg-[#fdf3e1] text-[#a76a00]", dot: "#e0a030" },
  positive: { border: "#2f9e63", icon: "bg-[#e6f5ec] text-[#1f7a4a]", dot: "#2f9e63" },
};

const KIND_ICON: Record<Kind, typeof TrendingUp> = {
  post_top: TrendingUp,
  post_low: TrendingDown,
  inactive: CalendarClock,
  visibility: TrendingDown,
  technical: KeyRound,
};

const relative = new Intl.RelativeTimeFormat("fr-FR", { numeric: "auto" });

export function ago(iso: string, now: number) {
  const minutes = Math.round((Date.parse(iso) - now) / 60_000);
  if (minutes > -1) return "à l’instant";
  if (minutes > -60) return relative.format(minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (hours > -24) return relative.format(hours, "hour");
  return relative.format(Math.round(hours / 24), "day");
}

export function AlertCard({
  alert,
  now,
  onDismiss,
  showAccount = true,
}: {
  alert: Alert;
  now: number;
  onDismiss: () => void;
  /** Off on an account's own pages, where the account is already known. */
  showAccount?: boolean;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const style = TONE_STYLE[alert.tone];
  const Icon = alert.kind === "technical" && alert.title.includes("bloqué") ? TriangleAlert : KIND_ICON[alert.kind];
  const action =
    alert.kind === "technical"
      ? { href: "/parametres", label: "Mettre à jour le token", external: false }
      : alert.url
        ? { href: alert.url, label: "Voir le post", external: true }
        : { href: `/comptes/${encodeURIComponent(alert.accountId)}/statistiques`, label: "Voir les statistiques", external: false };

  return (
    <li
      className="flex flex-col gap-3 border border-[#dfe3e8] border-l-[3px] bg-white p-4 sm:flex-row sm:items-center sm:gap-4"
      style={{ borderLeftColor: style.border }}
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        {alert.imageUrl && !imageFailed ? (
          <img
            src={alert.imageUrl}
            alt=""
            onError={() => setImageFailed(true)}
            className="size-12 shrink-0 rounded-[4px] bg-[#eef1f5] object-cover"
          />
        ) : (
          <span className={`grid size-10 shrink-0 place-items-center rounded-full ${style.icon}`}>
            <Icon size={18} />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="text-xs text-[#7a8494]">
            {showAccount && (
              <>
                <Link href={`/comptes/${encodeURIComponent(alert.accountId)}`} className="font-semibold text-[#384456] hover:text-[#238bd0] hover:underline">
                  @{alert.username}
                </Link>{" "}
                ·{" "}
              </>
            )}
            {ago(alert.createdAt, now)}
          </p>
          <h3 className="mt-0.5 text-[15px] font-bold leading-snug">{alert.title}</h3>
          <p className="mt-1 text-sm leading-6 text-[#5b6472]">{alert.detail}</p>
        </div>
      </div>
      <div className="flex gap-2 sm:shrink-0">
        {action.external ? (
          <a
            href={action.href}
            target="_blank"
            rel="noreferrer"
            className="flex h-10 flex-1 items-center justify-center gap-2 border border-[#cfd5dd] bg-white px-3 text-sm font-semibold hover:bg-[#f5f7f9] sm:h-9 sm:flex-none"
          >
            {action.label}
            <ExternalLink size={14} />
          </a>
        ) : (
          <Link
            href={action.href}
            className="flex h-10 flex-1 items-center justify-center gap-2 border border-[#cfd5dd] bg-white px-3 text-sm font-semibold hover:bg-[#f5f7f9] sm:h-9 sm:flex-none"
          >
            {action.label}
            <ArrowRight size={14} />
          </Link>
        )}
        <button
          type="button"
          onClick={onDismiss}
          title="Masquer cette alerte"
          aria-label={`Masquer l’alerte « ${alert.title} » de @${alert.username}`}
          className="grid size-10 shrink-0 place-items-center border border-transparent text-[#d4553c] hover:border-[#f3c9bf] hover:bg-[#fdf1ee] hover:text-[#b42318] sm:size-9"
        >
          <X size={17} />
        </button>
      </div>
    </li>
  );
}

