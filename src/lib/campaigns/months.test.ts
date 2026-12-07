import { describe, expect, it } from "vitest";
import { isMonthComplete, monthDueForPreparation, monthPeriod, recentMonths } from "./months";

describe("monthPeriod", () => {
  it("spans the whole month, leap years included", () => {
    expect(monthPeriod("2026-11")).toEqual({ start: "2026-11-01", end: "2026-11-30" });
    expect(monthPeriod("2028-02")).toEqual({ start: "2028-02-01", end: "2028-02-29" });
  });

  it("rejects anything that is not a month", () => {
    expect(() => monthPeriod("2026-13")).toThrow("Mois invalide.");
    expect(() => monthPeriod("2026-1")).toThrow("Mois invalide.");
  });
});

describe("recentMonths", () => {
  it("starts with the last complete month, across years", () => {
    expect(recentMonths(3, new Date("2027-01-02T08:00:00Z"))).toEqual(["2026-12", "2026-11", "2026-10"]);
  });
});

describe("isMonthComplete", () => {
  it("is complete only once its last day is over", () => {
    expect(isMonthComplete("2026-11", new Date("2026-11-30T20:00:00Z"))).toBe(false);
    expect(isMonthComplete("2026-11", new Date("2026-12-01T00:30:00Z"))).toBe(true);
  });
});

describe("monthDueForPreparation", () => {
  it("waits for the 2nd at 8 am, Paris time", () => {
    expect(monthDueForPreparation(new Date("2026-12-01T20:00:00Z"))).toBeNull();
    expect(monthDueForPreparation(new Date("2026-12-02T06:59:00Z"))).toBeNull(); // 7:59 in Paris
    expect(monthDueForPreparation(new Date("2026-12-02T07:00:00Z"))).toBe("2026-11"); // 8:00 in Paris
  });

  it("follows summer time", () => {
    expect(monthDueForPreparation(new Date("2026-07-02T05:59:00Z"))).toBeNull(); // 7:59 in Paris
    expect(monthDueForPreparation(new Date("2026-07-02T06:00:00Z"))).toBe("2026-06");
  });

  it("catches up after the 2nd, across years, until mid-month", () => {
    expect(monthDueForPreparation(new Date("2027-01-09T10:00:00Z"))).toBe("2026-12");
    expect(monthDueForPreparation(new Date("2026-12-15T10:00:00Z"))).toBeNull();
  });
});
