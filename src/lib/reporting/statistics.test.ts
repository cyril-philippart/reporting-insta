import { describe, expect, it } from "vitest";
import { calculateEvolution, checkConsistency, formatPercent, formatPoints, getEngagement, prorateMonthlyValue } from "./statistics";

describe("statistiques", () => {
  it("calcule une hausse", () => expect(calculateEvolution(150, 100)).toBe(50));
  it("laisse l'évolution indisponible avec une base nulle", () => expect(calculateEvolution(12, 0)).toBeNull());
  it("détecte un total cohérent", () => expect(checkConsistency([{ date: "2026-09-01", value: 4 }, { date: "2026-09-02", value: 6 }], 10)).toEqual({ status: "consistent", dailySum: 10 }));
  it("ne transforme pas une journée absente en zéro", () => expect(checkConsistency([{ date: "2026-09-01", value: null }], 0)).toEqual({ status: "unavailable", dailySum: null }));
});

describe("prorata mensuel", () => {
  it("estime le mois complet", () => expect(prorateMonthlyValue(160, 16, 31)).toBe(310));
  it("conserve une donnee indisponible", () => expect(prorateMonthlyValue(null, 16, 31)).toBeNull());
});

describe("getEngagement", () => {
  const report = (followers: number | null, current?: { posts: number; interactions: number }, previous = { posts: 3, interactions: 600 }) => ({
    account: { followersCount: followers },
    postStats: current ? { current, previous } : undefined,
  });

  it("averages post interactions and divides by followers", () => {
    const result = getEngagement(report(1_410, { posts: 3, interactions: 496 }));
    expect(result.rate).toBeCloseTo(11.73, 2);
    expect(result.previousRate).toBeCloseTo(14.18, 2);
    expect(result.delta).toBeCloseTo(-2.46, 2);
    expect(result.posts).toBe(3);
  });

  it("is unavailable without followers or posts", () => {
    expect(getEngagement(report(null, { posts: 2, interactions: 10 })).rate).toBeNull();
    expect(getEngagement(report(1_000, { posts: 0, interactions: 0 })).rate).toBeNull();
    expect(getEngagement(report(1_000)).rate).toBeNull();
  });

  it("formats French percentages and points", () => {
    expect(formatPercent(43.642)).toBe("43,6 %");
    expect(formatPoints(-1.25)).toBe("−1,3 pt");
  });
});
