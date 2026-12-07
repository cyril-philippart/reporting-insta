const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

export class CampaignError extends Error {}

/** First and last day of a "YYYY-MM" month. */
export function monthPeriod(month: string) {
  if (!MONTH_PATTERN.test(month)) throw new CampaignError("Mois invalide.");
  const [year, monthIndex] = month.split("-").map(Number);
  const last = new Date(Date.UTC(year, monthIndex, 0)).getUTCDate();
  return { start: `${month}-01`, end: `${month}-${String(last).padStart(2, "0")}` };
}

/** The last `count` complete months, most recent first: the ones reports are sent for. */
export function recentMonths(count = 12, now = new Date()) {
  return Array.from({ length: count }, (_, index) =>
    new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1 - index, 1)).toISOString().slice(0, 7),
  );
}

export function isMonthComplete(month: string, now = new Date()) {
  return monthPeriod(month).end < now.toISOString().slice(0, 10);
}

/** Reports are prepared automatically on the 2nd of the month from 8 am, Paris time. */
export const PREPARATION_DAY = 2;
export const PREPARATION_HOUR = 8;
/** A server that was down on the 2nd still catches up, but not with a stale month. */
export const CATCH_UP_UNTIL_DAY = 14;

function parisParts(now: Date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Paris",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(now)
      .map((part) => [part.type, part.value]),
  );
  return { year: Number(parts.year), month: Number(parts.month), day: Number(parts.day), hour: Number(parts.hour) };
}

/** The month whose reports should be prepared automatically now, or null outside the window. */
export function monthDueForPreparation(now = new Date()) {
  const { year, month, day, hour } = parisParts(now);
  if (day < PREPARATION_DAY || (day === PREPARATION_DAY && hour < PREPARATION_HOUR) || day > CATCH_UP_UNTIL_DAY)
    return null;
  const previous = month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
  return `${previous.year}-${String(previous.month).padStart(2, "0")}`;
}
