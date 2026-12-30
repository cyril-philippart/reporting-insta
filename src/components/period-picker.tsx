"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, X } from "lucide-react";

/**
 * One "Période" button opening a single calendar: the first tap is the start, the second the
 * end. Browsers' own date fields cannot chain (an iPhone does not let a page open the second
 * one), so the calendar is drawn here. Dates are "YYYY-MM-DD" days.
 */

const DAY_MS = 86_400_000;
const toDate = (day: string) => new Date(`${day}T00:00:00Z`);
const toDay = (date: Date) => date.toISOString().slice(0, 10);
const addDays = (day: string, count: number) => toDay(new Date(toDate(day).valueOf() + count * DAY_MS));
const monthOf = (day: string) => day.slice(0, 7);
function addMonths(month: string, count: number) {
  const [year, number] = month.split("-").map(Number);
  return toDay(new Date(Date.UTC(year, number - 1 + count, 1))).slice(0, 7);
}
const lastDayOf = (month: string) => addDays(`${addMonths(month, 1)}-01`, -1);

const monthTitle = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });
const dayMonth = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" });
const dayMonthYear = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const fullDay = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const WEEKDAYS = ["L", "M", "M", "J", "V", "S", "D"];

const first = (day: number) => (day === 1 ? "1er" : String(day));

/** "1er – 30 déc. 2026", "28 nov. – 3 déc. 2026", "15 déc. 2025 – 10 janv. 2026". */
export function periodLabel(start: string, end: string) {
  const a = toDate(start);
  const b = toDate(end);
  const startDay = first(a.getUTCDate());
  if (start === end) return `${startDay} ${dayMonthYear.format(a).split(" ").slice(1).join(" ")}`;
  if (start.slice(0, 7) === end.slice(0, 7)) return `${startDay} – ${first(b.getUTCDate())} ${dayMonthYear.format(b).split(" ").slice(1).join(" ")}`;
  if (start.slice(0, 4) === end.slice(0, 4)) return `${startDay} ${dayMonth.format(a).split(" ").slice(1).join(" ")} – ${first(b.getUTCDate())} ${dayMonthYear.format(b).split(" ").slice(1).join(" ")}`;
  return `${startDay} ${dayMonthYear.format(a).split(" ").slice(1).join(" ")} – ${first(b.getUTCDate())} ${dayMonthYear.format(b).split(" ").slice(1).join(" ")}`;
}

function presets(today: string) {
  const month = monthOf(today);
  const previous = addMonths(month, -1);
  return [
    { label: "Ce mois-ci", start: `${month}-01`, end: today },
    { label: "Mois dernier", start: `${previous}-01`, end: lastDayOf(previous) },
    { label: "7 derniers jours", start: addDays(today, -6), end: today },
    { label: "30 derniers jours", start: addDays(today, -29), end: today },
  ];
}

export function PeriodPicker({ start, end, today, onChange, disabled = false }: { start: string; end: string; today: string; onChange: (start: string, end: string) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const titleId = useId();
  return (
    <div className="min-w-0">
      <span className="mb-2 block text-xs font-semibold uppercase text-[#687386]" id={titleId}>
        Période
      </span>
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={disabled}
        aria-labelledby={titleId}
        aria-haspopup="dialog"
        aria-expanded={open}
        className="flex h-11 w-full min-w-0 items-center gap-2.5 border border-[#cfd5dd] bg-white px-3 text-left text-sm font-semibold text-[#172033] hover:border-[#aeb8c4] disabled:opacity-60"
      >
        <CalendarDays size={18} className="shrink-0 text-[#687386]" />
        <span className="min-w-0 flex-1 truncate">{periodLabel(start, end)}</span>
        <ChevronDown size={16} className="shrink-0 text-[#687386]" />
      </button>
      {open && (
        <PeriodDialog
          start={start}
          end={end}
          today={today}
          onClose={() => setOpen(false)}
          onApply={(nextStart, nextEnd) => {
            setOpen(false);
            onChange(nextStart, nextEnd);
          }}
        />
      )}
    </div>
  );
}

function PeriodDialog({ start, end, today, onClose, onApply }: { start: string; end: string; today: string; onClose: () => void; onApply: (start: string, end: string) => void }) {
  // The choice in progress: a start alone means the next tap is the end.
  const [draft, setDraft] = useState<{ start: string; end: string | null }>({ start, end });
  const [month, setMonth] = useState(monthOf(end));
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    // The page behind does not scroll while the calendar is open.
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panel.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  function pick(day: string) {
    if (draft.end !== null || day < draft.start) setDraft({ start: day, end: null });
    else setDraft({ start: draft.start, end: day });
  }

  // Monday-first grid of the month, with blanks before the 1st.
  const firstDay = `${month}-01`;
  const lead = (toDate(firstDay).getUTCDay() + 6) % 7;
  const days = Array.from({ length: Number(lastDayOf(month).slice(8)) }, (_, index) => addDays(firstDay, index));
  const canGoNext = month < monthOf(today);

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-[#172033]/40 sm:items-center sm:p-4" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <div
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Choisir la période"
        className="max-h-[92vh] w-full overflow-y-auto bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_20px_60px_rgba(23,32,51,0.25)] outline-none sm:max-w-[380px] sm:rounded-[6px]"
      >
        <div className="flex items-center justify-between border-b border-[#eef1f5] px-4 py-3">
          <h3 className="text-base font-bold text-[#172033]">Choisir la période</h3>
          <button type="button" onClick={onClose} aria-label="Fermer" className="grid size-9 place-items-center text-[#536074] hover:bg-[#f1f3f5]">
            <X size={18} />
          </button>
        </div>

        <div className="flex flex-wrap gap-2 px-4 pt-3">
          {presets(today).map((preset) => {
            const active = draft.start === preset.start && draft.end === preset.end;
            return (
              <button
                key={preset.label}
                type="button"
                onClick={() => onApply(preset.start, preset.end)}
                className={`h-8 rounded-full border px-3 text-xs font-semibold ${active ? "border-[#172033] bg-[#172033] text-white" : "border-[#cfd5dd] bg-white text-[#3a4559] hover:bg-[#f5f7f9]"}`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <div className="px-4 pt-4">
          <div className="mb-2 flex items-center justify-between">
            <button type="button" onClick={() => setMonth(addMonths(month, -1))} aria-label="Mois précédent" className="grid size-9 place-items-center text-[#172033] hover:bg-[#f1f3f5]">
              <ChevronLeft size={18} />
            </button>
            <p className="text-sm font-bold capitalize text-[#172033]" aria-live="polite">
              {monthTitle.format(toDate(firstDay))}
            </p>
            <button type="button" onClick={() => setMonth(addMonths(month, 1))} disabled={!canGoNext} aria-label="Mois suivant" className="grid size-9 place-items-center text-[#172033] hover:bg-[#f1f3f5] disabled:opacity-30 disabled:hover:bg-transparent">
              <ChevronRight size={18} />
            </button>
          </div>
          <div className="grid grid-cols-7 text-center text-[11px] font-semibold text-[#7a8494]">
            {WEEKDAYS.map((weekday, index) => (
              <span key={index} className="py-1">
                {weekday}
              </span>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {Array.from({ length: lead }, (_, index) => (
              <span key={`blank-${index}`} />
            ))}
            {days.map((day) => {
              const future = day > today;
              const isStart = day === draft.start;
              const isEnd = day === draft.end;
              const inside = draft.end !== null && day > draft.start && day < draft.end;
              const edge = isStart || isEnd;
              // The band between start and end, drawn behind the day numbers.
              const band = draft.end !== null && draft.start !== draft.end && (inside || (isStart && day < draft.end) || (isEnd && day > draft.start));
              return (
                <div key={day} className={`relative py-0.5 ${band ? `before:absolute before:inset-y-0.5 before:bg-[#e8f1fb] ${isStart ? "before:left-1/2 before:right-0" : isEnd ? "before:left-0 before:right-1/2" : "before:inset-x-0"}` : ""}`}>
                  <button
                    type="button"
                    disabled={future}
                    onClick={() => pick(day)}
                    aria-label={fullDay.format(toDate(day))}
                    aria-pressed={edge}
                    className={`relative mx-auto grid size-10 place-items-center rounded-full text-sm ${
                      edge ? "bg-[#172033] font-bold text-white" : future ? "text-[#c4cad3]" : `${day === today ? "font-bold text-[#238bd0]" : "text-[#172033]"} hover:bg-[#dbe8f6]`
                    }`}
                  >
                    {Number(day.slice(8))}
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        <div className="mt-3 flex items-center justify-between gap-3 border-t border-[#eef1f5] px-4 py-3">
          <p className="min-w-0 text-sm text-[#536074]">
            {draft.end === null ? (
              <>
                Du <b className="text-[#172033]">{dayMonth.format(toDate(draft.start))}</b> au… <span className="text-[#7a8494]">touchez la date de fin</span>
              </>
            ) : (
              <b className="text-[#172033]">{periodLabel(draft.start, draft.end)}</b>
            )}
          </p>
          <button
            type="button"
            disabled={draft.end === null}
            onClick={() => draft.end && onApply(draft.start, draft.end)}
            className="h-10 shrink-0 bg-[#172033] px-4 text-sm font-semibold text-white hover:bg-[#273550] disabled:opacity-40"
          >
            Valider
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
