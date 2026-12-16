import { describe, expect, it } from "vitest";
import type { TopContent } from "../reporting/types";
import {
  evaluateSnapshot,
  inactivityAlert,
  median,
  postAlerts,
  tokenExpiryAlert,
  visibilityAlert,
  weekKey,
} from "./rules";

const NOW = new Date("2026-12-16T09:00:00Z");
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString();

function post(id: string, age: number, views: number | null, type: TopContent["type"] = "Reel"): TopContent {
  return { id, caption: null, type, publishedAt: daysAgo(age), imageUrl: null, permalink: `https://instagram.com/p/${id}`, views, reach: null, interactions: null };
}

/** Eight older Reels around 1 000 views. */
const history = Array.from({ length: 8 }, (_, index) => post(`old${index}`, 12 + index * 3, 900 + index * 30));

describe("median", () => {
  it("handles odd, even and empty lists", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([])).toBeNull();
  });
});

describe("postAlerts", () => {
  it("flags a post well above the usual views", () => {
    const alerts = postAlerts("acc", [post("hit", 4, 3000), ...history], NOW);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ key: "post_top:acc:hit", kind: "post_top", tone: "positive" });
    expect(alerts[0].detail).toContain("Ce Reel");
  });

  it("flags a post well below the usual views, after three days only", () => {
    expect(postAlerts("acc", [post("low", 4, 200), ...history], NOW)[0]).toMatchObject({ kind: "post_low", tone: "warning" });
    expect(postAlerts("acc", [post("low", 2.5, 200), ...history], NOW)).toEqual([]);
  });

  it("ignores posts too recent, too old, or without enough history", () => {
    expect(postAlerts("acc", [post("fresh", 1, 5000), ...history], NOW)).toEqual([]);
    expect(postAlerts("acc", [post("old", 11, 5000), ...history], NOW)).toEqual([]);
    expect(postAlerts("acc", [post("hit", 4, 5000), ...history.slice(0, 3)], NOW)).toEqual([]);
  });

  it("compares a post with its own format when there is enough history", () => {
    const photos = Array.from({ length: 6 }, (_, index) => post(`photo${index}`, 12 + index, 100, "Publication"));
    // 300 views: average for the Reels, three times the usual photo.
    const alerts = postAlerts("acc", [post("photo", 4, 300, "Publication"), ...history, ...photos], NOW);
    expect(alerts[0]).toMatchObject({ key: "post_top:acc:photo" });
    expect(alerts[0].detail).toContain("Cette publication publiée");
  });

  it("stays quiet for an ordinary post", () => {
    expect(postAlerts("acc", [post("normal", 4, 1100), ...history], NOW)).toEqual([]);
  });
});

describe("inactivityAlert", () => {
  it("warns after ten days without a post, keyed on the last post", () => {
    const alert = inactivityAlert("acc", [post("last", 12.5, 100), post("before", 20, 100)], NOW);
    expect(alert).toMatchObject({ key: "inactive:acc:last", title: "Aucune publication depuis 12 jours" });
  });

  it("stays quiet when the account posts regularly", () => {
    expect(inactivityAlert("acc", [post("last", 3, 100)], NOW)).toBeNull();
  });

  it("warns when the account has never posted", () => {
    expect(inactivityAlert("acc", [], NOW)?.key).toBe("inactive:acc:none");
  });
});

describe("visibilityAlert", () => {
  const snapshot = (views: [number | null, number | null], reach: [number | null, number | null]) => ({
    posts: [],
    views: { current: views[0], previous: views[1] },
    reach: { current: reach[0], previous: reach[1] },
  });

  it("reports a drop of 30 % or more", () => {
    const alert = visibilityAlert("acc", snapshot([600, 1000], [900, 1000]), NOW);
    expect(alert?.detail).toContain("Vues : −40 %");
    expect(alert?.detail).not.toContain("Couverture");
    expect(alert?.key).toBe("visibility:acc:2026-12-14");
  });

  it("ignores small drops, small accounts and missing data", () => {
    expect(visibilityAlert("acc", snapshot([800, 1000], [800, 1000]), NOW)).toBeNull();
    expect(visibilityAlert("acc", snapshot([50, 200], [50, 200]), NOW)).toBeNull();
    expect(visibilityAlert("acc", snapshot([null, 1000], [500, null]), NOW)).toBeNull();
  });
});

describe("weekKey", () => {
  it("returns the Monday of the week in Paris", () => {
    expect(weekKey(new Date("2026-12-14T00:30:00Z"))).toBe("2026-12-14");
    // Sunday 23:30 UTC is already Monday 00:30 in Paris.
    expect(weekKey(new Date("2026-12-20T23:30:00Z"))).toBe("2026-12-21");
    expect(weekKey(new Date("2026-12-20T12:00:00Z"))).toBe("2026-12-14");
  });
});

describe("tokenExpiryAlert", () => {
  it("warns a week before the expiry, and once expired", () => {
    expect(tokenExpiryAlert("acc", daysAgo(-20), NOW)).toBeNull();
    expect(tokenExpiryAlert("acc", daysAgo(-5), NOW)?.key).toBe("technical:acc:token_expiring");
    expect(tokenExpiryAlert("acc", daysAgo(1), NOW)?.key).toBe("technical:acc:token_invalid");
    expect(tokenExpiryAlert("acc", null, NOW)).toBeNull();
  });
});

describe("evaluateSnapshot", () => {
  it("combines every rule", () => {
    const alerts = evaluateSnapshot(
      "acc",
      { posts: [post("hit", 11.5, 5000), ...history], views: { current: 100, previous: 1000 }, reach: { current: null, previous: null } },
      NOW,
    );
    expect(alerts.map((alert) => alert.kind).sort()).toEqual(["inactive", "visibility"]);
  });
});
