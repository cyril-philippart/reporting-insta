import { describe, expect, it } from "vitest";
import { isRefreshDue, REFRESH_AFTER_MS } from "./token-refresh";

describe("isRefreshDue", () => {
  const now = Date.parse("2026-12-02T12:00:00.000Z");

  it("waits while the token is less than a week old", () => {
    expect(isRefreshDue(new Date(now - REFRESH_AFTER_MS + 60_000).toISOString(), now)).toBe(false);
  });

  it("refreshes once the token is a week old", () => {
    expect(isRefreshDue(new Date(now - REFRESH_AFTER_MS).toISOString(), now)).toBe(true);
  });

  it("refreshes when the issue date is unknown", () => {
    expect(isRefreshDue("", now)).toBe(true);
  });
});
