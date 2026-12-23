import { describe, expect, it } from "vitest";
import { parisTime, summarizePerformance } from "./performance";
import type { TopContent } from "../reporting/types";

function post(id: number, type: TopContent["type"], publishedAt: string, views: number, caption = "Texte"): TopContent {
  return { id: String(id), caption, type, publishedAt, imageUrl: null, permalink: "", views, reach: views, interactions: Math.round(views / 10), likes: null, comments: null, saves: 1, shares: 2 };
}

describe("parisTime", () => {
  it("donne le jour et l’heure à Paris", () => {
    // Monday 21 December 2026, 17:30 UTC = 18:30 in Paris.
    expect(parisTime("2026-12-21T17:30:00Z")).toEqual({ weekday: 0, hour: 18 });
    // Sunday 23:30 UTC = Monday 00:30 in Paris.
    expect(parisTime("2026-12-20T23:30:00Z")).toEqual({ weekday: 0, hour: 0 });
  });
});

describe("summarizePerformance", () => {
  const posts = [
    post(1, "Reel", "2026-12-21T17:30:00Z", 6000, "Coulisses #boucherie #paris"),
    post(2, "Reel", "2026-12-17T17:30:00Z", 4000),
    post(3, "Carrousel", "2026-12-15T09:00:00Z", 2000, "x".repeat(150)),
    post(4, "Publication", "2026-12-10T11:00:00Z", 1000),
    post(5, "Publication", "2026-12-08T23:00:00Z", 500),
  ];
  const summary = summarizePerformance(posts, 1200);

  it("calcule les moyennes par format", () => {
    expect(summary.byFormat.map((item) => [item.label, item.posts, item.views])).toEqual([
      ["Reel", 2, 5000],
      ["Carrousel", 1, 2000],
      ["Publication", 2, 750],
    ]);
    // 10 interactions per 100 views for every post here.
    expect(summary.byFormat[0].engagement).toBe(10);
  });

  it("range les posts par créneau horaire, nuit comprise", () => {
    expect(summary.byTime.map((item) => [item.label, item.posts])).toEqual([
      ["matin (6 h – 11 h)", 1],
      ["midi (11 h – 14 h)", 1],
      ["soirée (18 h – 22 h)", 2],
      ["nuit (22 h – 6 h)", 1],
    ]);
  });

  it("repère les meilleurs et les moins bons posts sans les mélanger", () => {
    expect(summary.best[0]).toMatchObject({ format: "Reel", views: 6000, weekday: "lundi", hour: 18 });
    expect(summary.best.map((item) => item.views)).toEqual([6000, 4000]);
    expect(summary.weakest.map((item) => item.views)).toEqual([500, 1000]);
    expect(summary.byHashtags.map((item) => item.label)).toEqual(["aucun hashtag", "1 à 5 hashtags"]);
  });
});
