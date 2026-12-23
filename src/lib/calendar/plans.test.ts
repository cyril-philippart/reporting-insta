import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PlanSuggestion } from "../ai/editorial-plan";
import type { SavedPlan } from "./plans";

// The stores open data/cynes-reporting.sqlite under the working directory: a temporary one here.
const directory = mkdtempSync(join(tmpdir(), "cynes-plans-"));
const start = process.cwd();
let plans: typeof import("./plans");
let store: typeof import("./store");

beforeAll(async () => {
  process.chdir(directory);
  plans = await import("./plans");
  store = await import("./store");
});

afterAll(() => {
  process.chdir(start);
  // The database stays open until the worker ends: Windows refuses to delete it before.
  try {
    rmSync(directory, { recursive: true, force: true });
  } catch {
    // Left in the system's temporary folder.
  }
});

const ACCOUNT = "test-account";
const suggestion = (date: string, format: PlanSuggestion["format"], title: string, time = "12:00"): PlanSuggestion => ({
  date,
  time,
  format,
  title,
  idea: "",
  caption: "",
  hashtags: "",
  why: "",
});
const SUGGESTIONS = [
  suggestion("2027-01-01", "Story", "Coulisses", "10:00"),
  suggestion("2027-01-03", "Carrousel", "L’équipe"),
  suggestion("2027-01-06", "Reel", "Une identité"),
  suggestion("2027-01-09", "Carrousel", "Les détails"),
];
const KEYS = ["2027-01-01#story", "2027-01-03", "2027-01-06", "2027-01-09"];

/** A calendar post as the plan adds it: notes start with the title, 12:00 in Paris is 11:00 UTC in January. */
function addPost(date: string, format: PlanSuggestion["format"], title: string, status: "draft" | "published" = "draft", hour = "11:00") {
  return store.savePlannedPost({ accountId: ACCOUNT, format, caption: "", hashtags: "", notes: `${title}\n\nÀ préparer : …`, scheduledAt: `${date}T${hour}:00.000Z`, status, mediaIds: [] });
}

function seed(addedPosts?: Record<string, string>) {
  const plan: SavedPlan = {
    accountId: ACCOUNT,
    month: "2027-01",
    count: 4,
    context: "",
    summary: {} as SavedPlan["summary"],
    plan: { analysis: { works: [], weaker: [], recommendations: [] }, posts: SUGGESTIONS },
    selected: [],
    added: KEYS,
    addedPosts,
    createdAt: "2026-12-22T10:00:00.000Z",
  };
  plans.savePlan(plan);
}

const postsOfAccount = () => store.listPlannedPosts("2026-12-01T00:00:00.000Z", "2027-02-15T00:00:00.000Z", ACCOUNT);

describe("undoPlanAdditions", () => {
  it("takes one suggestion back out, found by its link, and ticks it again", () => {
    const linked = addPost("2027-01-03", "Carrousel", "L’équipe");
    addPost("2027-01-01", "Story", "Coulisses", "draft", "09:00");
    addPost("2027-01-06", "Reel", "Une identité");
    addPost("2027-01-09", "Carrousel", "Les détails", "published");
    // Someone else's post the same day, same format, other title: never touched.
    addPost("2027-01-06", "Reel", "Autre chose");
    seed({ "2027-01-03": linked.id });

    const undone = plans.undoPlanAdditions(ACCOUNT, ["2027-01-03"]);
    expect(undone?.removed).toBe(1);
    expect(store.getPlannedPost(linked.id)).toBeNull();
    expect(undone?.plan.added).toEqual(["2027-01-01#story", "2027-01-06", "2027-01-09"]);
    expect(undone?.plan.selected).toEqual(["2027-01-03"]);
    expect(undone?.plan.addedPosts).toEqual({});
  });

  it("takes all the others back out by day, format and title (older additions), keeping published posts", () => {
    const undone = plans.undoPlanAdditions(ACCOUNT);
    expect(undone).toMatchObject({ removed: 2, kept: 1 });
    expect(undone?.plan.added).toEqual(["2027-01-09"]);
    expect(postsOfAccount().map((post) => post.notes.split("\n")[0]).sort()).toEqual(["Autre chose", "Les détails"]);
  });

  it("does nothing without a plan", () => {
    expect(plans.undoPlanAdditions("nobody")).toBeNull();
  });
});

describe("resetPlan", () => {
  it("deletes the plan after taking its posts back out", () => {
    addPost("2027-01-03", "Carrousel", "L’équipe");
    seed();
    expect(plans.resetPlan(ACCOUNT)).toEqual({ removed: 1, kept: 1 });
    expect(plans.getSavedPlan(ACCOUNT)).toBeNull();
    expect(postsOfAccount().map((post) => post.notes.split("\n")[0]).sort()).toEqual(["Autre chose", "Les détails"]);
  });
});
