"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, CalendarClock } from "lucide-react";
import { apiFetch } from "./api-fetch";
import { dayKey } from "@/lib/calendar/dates";
import { suggestionKey } from "@/lib/calendar/plan-keys";
import type { SavedPlan } from "@/lib/calendar/plans";

const monthName = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric" });

/** The editorial plan's ideas still to come that are not validated (added to the calendar) yet. */
export type PendingPlan = { month: string; count: number };

export function usePendingPlan(accountId: string | undefined) {
  const [pending, setPending] = useState<PendingPlan | null>(null);
  useEffect(() => {
    if (!accountId) return;
    let live = true;
    apiFetch(`/api/calendar/plan?${new URLSearchParams({ accountId })}`)
      .then((response) => (response.ok ? response.json() : null))
      .catch(() => null)
      .then((plan: SavedPlan | null) => {
        if (!live) return;
        const today = dayKey(new Date());
        const count = (plan?.plan?.posts ?? []).filter((post) => post.date >= today && !plan?.added.includes(suggestionKey(post))).length;
        setPending(plan && count ? { month: plan.month, count } : null);
      });
    return () => {
      live = false;
    };
  }, [accountId]);
  return pending;
}

/** Tells that the editorial plan must be validated before its contents show in the calendar. */
export function PendingPlanNotice({ accountId, pending }: { accountId: string; pending: PendingPlan }) {
  const [year, month] = pending.month.split("-").map(Number);
  const label = year && month ? monthName.format(new Date(year, month - 1, 1)) : pending.month;
  const plural = pending.count > 1;
  return (
    <div className="flex flex-wrap items-center gap-3 border border-[#f0d9a8] bg-[#fff8e8] px-4 py-3 text-sm text-[#5c4a1e]">
      <CalendarClock size={18} className="shrink-0 text-[#b7791f]" aria-hidden />
      <p className="min-w-0 flex-1">
        <b className="text-[#3d3112]">Calendrier éditorial de {label} pas encore validé.</b>{" "}
        {pending.count} contenu{plural ? "s" : ""} proposé{plural ? "s" : ""} attend{plural ? "ent" : ""} votre validation : ils apparaîtront ici une fois ajoutés au calendrier.
      </p>
      <Link
        href={`/comptes/${encodeURIComponent(accountId)}/editorial`}
        className="inline-flex h-9 items-center gap-1.5 bg-[#172033] px-3 font-semibold text-white hover:bg-[#273550]"
      >
        Valider le calendrier
        <ArrowRight size={15} />
      </Link>
    </div>
  );
}

/** The same message as a small card, laid over the week (lightly veiled) so it still shows behind. */
export function PendingPlanCard({ accountId, pending }: { accountId: string; pending: PendingPlan }) {
  const [year, month] = pending.month.split("-").map(Number);
  const label = year && month ? monthName.format(new Date(year, month - 1, 1)) : pending.month;
  const plural = pending.count > 1;
  return (
    <div className="absolute inset-0 z-10 grid place-items-center bg-white/55 p-4 backdrop-blur-[1.5px]">
      <div role="status" className="w-full max-w-[340px] border border-[#dfe3e8] bg-white px-4 py-3.5 text-center shadow-[0_10px_30px_rgba(23,32,51,0.14)]">
        <p className="flex items-center justify-center gap-2 text-sm font-bold text-[#172033]">
          <CalendarClock size={16} className="shrink-0 text-[#b7791f]" aria-hidden />
          Calendrier de {label} à valider
        </p>
        <p className="mt-1 text-xs leading-relaxed text-[#536074]">
          {pending.count} contenu{plural ? "s" : ""} proposé{plural ? "s" : ""} attend{plural ? "ent" : ""} votre validation. Ils apparaîtront ici une fois ajoutés au calendrier.
        </p>
        <Link
          href={`/comptes/${encodeURIComponent(accountId)}/editorial`}
          className="mt-3 inline-flex h-8 items-center gap-1.5 bg-[#172033] px-3 text-xs font-semibold text-white hover:bg-[#273550]"
        >
          Valider le calendrier
          <ArrowRight size={14} />
        </Link>
      </div>
    </div>
  );
}
