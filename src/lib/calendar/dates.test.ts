import { describe, expect, it } from "vitest";
import { dayKey, fromInputs, moveToDay, shiftAnchor, startOfWeek, toInputs, visibleDays } from "./dates";

describe("visibleDays", () => {
  it("affiche six semaines à partir du lundi de la semaine du 1er", () => {
    const days = visibleDays(new Date(2026, 11, 21), "month");
    expect(days).toHaveLength(42);
    // 1 December 2026 is a Tuesday: the grid starts on Monday 30 November.
    expect(dayKey(days[0])).toBe("2026-11-30");
    expect(dayKey(days[41])).toBe("2027-01-10");
  });

  it("affiche la semaine du lundi au dimanche", () => {
    const days = visibleDays(new Date(2026, 11, 27), "week");
    expect(days.map(dayKey)).toEqual(["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27"]);
  });
});

describe("navigation", () => {
  it("passe au mois ou à la semaine suivante", () => {
    expect(dayKey(shiftAnchor(new Date(2026, 11, 21), "month", 1))).toBe("2027-01-01");
    expect(dayKey(shiftAnchor(new Date(2026, 11, 21), "week", -1))).toBe("2026-12-14");
    expect(dayKey(startOfWeek(new Date(2026, 11, 20)))).toBe("2026-12-14");
  });
});

describe("heures", () => {
  it("garde l’heure quand un post change de jour", () => {
    const moved = moveToDay(fromInputs("2026-12-21", "18:30"), new Date(2026, 11, 24));
    expect(toInputs(moved)).toEqual({ date: "2026-12-24", time: "18:30" });
  });
});
