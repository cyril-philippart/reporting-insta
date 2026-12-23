import { describe, expect, it } from "vitest";
import { cleanCounts, suggestionKey } from "./plan-keys";

describe("plan-keys", () => {
  it("distingue la story du post le même jour, et garde la date seule pour les posts", () => {
    expect(suggestionKey({ date: "2027-01-12", format: "Story" })).toBe("2027-01-12#story");
    expect(suggestionKey({ date: "2027-01-12", format: "Reel" })).toBe("2027-01-12");
  });

  it("borne les quantités demandées et refuse un planning vide", () => {
    expect(cleanCounts({ feed: "8", reels: 50, stories: -3 })).toEqual({ feed: 8, reels: 12, stories: 0 });
    expect(cleanCounts({ feed: 0, reels: 0, stories: 0 })).toBeNull();
    expect(cleanCounts(null)).toBeNull();
  });
});
