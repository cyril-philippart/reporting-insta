/**
 * Calendar grid in the browser's local time (Paris for the agency): weeks start on Monday,
 * a month view always shows six full weeks.
 */
export type CalendarView = "month" | "week";

export function addDays(date: Date, days: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

export function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function startOfWeek(date: Date) {
  const day = startOfDay(date);
  return addDays(day, -((day.getDay() + 6) % 7));
}

/** "2026-12-21" in local time. */
export function dayKey(date: Date) {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Days shown for the view around the anchor date: 42 for a month, 7 for a week. */
export function visibleDays(anchor: Date, view: CalendarView): Date[] {
  const first = view === "month" ? startOfWeek(new Date(anchor.getFullYear(), anchor.getMonth(), 1)) : startOfWeek(anchor);
  return Array.from({ length: view === "month" ? 42 : 7 }, (_, index) => addDays(first, index));
}

/** The anchor moved one month or one week forward (1) or back (-1). */
export function shiftAnchor(anchor: Date, view: CalendarView, step: 1 | -1) {
  return view === "month" ? new Date(anchor.getFullYear(), anchor.getMonth() + step, 1) : addDays(anchor, 7 * step);
}

/** Same time of day, on another day (drag and drop). */
export function moveToDay(instant: string, day: Date) {
  const time = new Date(instant);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), time.getHours(), time.getMinutes()).toISOString();
}

/** Local "YYYY-MM-DD" and "HH:MM" from an ISO instant, for date and time inputs. */
export function toInputs(instant: string) {
  const date = new Date(instant);
  const pad = (value: number) => String(value).padStart(2, "0");
  return { date: dayKey(date), time: `${pad(date.getHours())}:${pad(date.getMinutes())}` };
}

export function fromInputs(date: string, time: string) {
  const [year, month, day] = date.split("-").map(Number);
  const [hours, minutes] = time.split(":").map(Number);
  return new Date(year, month - 1, day, hours, minutes).toISOString();
}
