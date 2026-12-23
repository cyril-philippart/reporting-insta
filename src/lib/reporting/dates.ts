const DAY_MS = 86_400_000;

export function parseDate(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error("Date invalide.");
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.valueOf()) || formatDate(date) !== value) throw new Error("Date invalide.");
  return date;
}

export function formatDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(value: string, days: number): string {
  return formatDate(new Date(parseDate(value).valueOf() + days * DAY_MS));
}

export function daysInclusive(start: string, end: string): number {
  const days = Math.round((parseDate(end).valueOf() - parseDate(start).valueOf()) / DAY_MS) + 1;
  if (days < 1) throw new Error("La date de fin doit être postérieure à la date de début.");
  return days;
}

export function listDays(start: string, end: string): string[] {
  const count = daysInclusive(start, end);
  return Array.from({ length: count }, (_, index) => addDays(start, index));
}

export function previousPeriod(start: string, end: string) {
  const count = daysInclusive(start, end);
  return { start: addDays(start, -count), end: addDays(start, -1) };
}

const monthFormatter = new Intl.DateTimeFormat("fr-FR", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

const shortDateFormatter = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

const dayMonthFormatter = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});

export function formatPeriodLabel(start: string, end: string): string {
  const startDate = parseDate(start);
  const endDate = parseDate(end);
  const sameMonth = startDate.getUTCFullYear() === endDate.getUTCFullYear()
    && startDate.getUTCMonth() === endDate.getUTCMonth();

  if (sameMonth) {
    const label = monthFormatter.format(startDate);
    return label.charAt(0).toUpperCase() + label.slice(1);
  }

  return `Du ${shortDateFormatter.format(startDate)} au ${shortDateFormatter.format(endDate)}`;
}

export function formatDayMonth(value: string): string {
  return dayMonthFormatter.format(parseDate(value));
}

export function validateInsightsPeriod(start: string, end: string, today = formatDate(new Date())) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end)) throw new Error("Période invalide.");
  if (start > end) throw new Error("La date de début doit précéder la date de fin.");
  if (end > today) throw new Error("La période ne peut pas se terminer dans le futur.");
  // No retention limit: Meta serves account insights well beyond 90 days (checked back to 2025).
  return { count: daysInclusive(start, end), previous: previousPeriod(start, end) };
}

const shortMonthFormatter = new Intl.DateTimeFormat("fr-FR", { month: "short", timeZone: "UTC" });
const numericDayMonthFormatter = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", timeZone: "UTC" });

/** Compact period label for mobile, e.g. "août" or "02/08–31/08". */
export function formatPeriodShort(start: string, end: string): string {
  const startDate = parseDate(start);
  const endDate = parseDate(end);
  const sameMonth = startDate.getUTCFullYear() === endDate.getUTCFullYear()
    && startDate.getUTCMonth() === endDate.getUTCMonth();
  if (sameMonth) return shortMonthFormatter.format(startDate);
  return `${numericDayMonthFormatter.format(startDate)}–${numericDayMonthFormatter.format(endDate)}`;
}

/**
 * From the 1st of the month to the given day, and the same days of the previous month
 * (cut at its last day: 1–31 March is compared with 1–28 February).
 */
export function monthToDate(today: string) {
  const [year, month, day] = today.split("-").map(Number);
  const previousLength = new Date(Date.UTC(year, month - 1, 0)).getUTCDate();
  const previousStart = formatDate(new Date(Date.UTC(year, month - 2, 1)));
  return {
    start: `${today.slice(0, 7)}-01`,
    end: today,
    previousStart,
    previousEnd: formatDate(new Date(Date.UTC(year, month - 2, Math.min(day, previousLength)))),
  };
}

/**
 * The line under the followers count: the date it is at. Reports saved before followersDate
 * existed are dated at the end of the period, as before.
 */
export function followersCaption(period: { end: string }, followersDate?: string): string {
  const date = followersDate ?? period.end;
  if (date > period.end) return `Nombre actuel, au ${formatDayMonth(date)} (historique indisponible)`;
  return `Total au ${formatDayMonth(date)}`;
}
