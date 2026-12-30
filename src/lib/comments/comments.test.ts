import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../accounts/store", () => ({
  getAccountToken: (id: string) => (id === "acc" ? "token-test" : null),
  listAccounts: () => [],
}));

const { actOnComment, buildThreads, getCommentInbox, isoTime } = await import("./service");
const { isNew, isUnanswered, latestTimestamp, unreadCount } = await import("./types");

const OWN = "1784";

describe("fils de commentaires", () => {
  const raw = [
    { id: "r1", text: "Merci !", timestamp: "2026-12-28T17:01:48+0000", username: "moi", parent_id: "c1", from: { id: OWN, username: "moi" } },
    { id: "c2", text: "Ouvert dimanche ?", timestamp: "2026-12-28T17:00:01+0000", from: { id: "9", username: "lea" } },
    { id: "c1", text: "Superbe", timestamp: "2026-12-28T16:35:46+0000", from: { id: "8", username: "jules" }, replies: { data: [{ id: "r1", text: "Merci !", timestamp: "2026-12-28T17:01:48+0000" }, { id: "r0", text: "Pareil", timestamp: "2026-12-28T16:50:00+0000", from: { id: "7", username: "sam" } }] } },
  ];
  const threads = buildThreads(raw, OWN, "moi");

  it("range les réponses sous leur commentaire, sans doublon", () => {
    expect(threads.map((thread) => thread.id)).toEqual(["c2", "c1"]);
    expect(threads[1].replies.map((reply) => reply.id)).toEqual(["r0", "r1"]);
  });
  it("reconnaît les réponses du compte", () => {
    expect(threads[1].replies[1].own).toBe(true);
    expect(isUnanswered(threads[1])).toBe(false);
    expect(isUnanswered(threads[0])).toBe(true);
  });
  it("convertit les dates d’Instagram", () => expect(isoTime("2026-12-28T17:01:48+0000")).toBe("2026-12-28T17:01:48.000Z"));
});

describe("nouveaux commentaires", () => {
  const comment = (id: string, timestamp: string, own = false) => ({ id, text: "", username: own ? "moi" : "x", timestamp, likeCount: null, hidden: false, own, replies: [] });
  const inbox = {
    username: "moi",
    fetchedAt: "2026-12-30T12:00:00.000Z",
    posts: [{ id: "p", caption: null, permalink: "", imageUrl: null, type: "Reel" as const, publishedAt: "", commentsCount: 3, comments: [
      { ...comment("a", "2026-12-29T10:00:00.000Z"), replies: [comment("a1", "2026-12-29T11:00:00.000Z", true)] },
      comment("b", "2026-12-10T10:00:00.000Z"),
    ] }],
  };

  it("compte ce qui est arrivé depuis la dernière visite, hors réponses du compte", () => {
    expect(unreadCount(inbox, "2026-12-01T00:00:00.000Z")).toBe(2);
    expect(unreadCount(inbox, "2026-12-29T10:00:00.000Z")).toBe(0);
  });
  it("sans visite, ne compte que les 7 derniers jours", () => expect(unreadCount(inbox, null)).toBe(1));
  it("le dernier commentaire vu est celui des autres", () => expect(latestTimestamp(inbox)).toBe("2026-12-29T10:00:00.000Z"));
  it("une réponse du compte n’est jamais nouvelle", () => expect(isNew(comment("z", "2026-12-30T11:00:00.000Z", true), null, inbox.fetchedAt)).toBe(false));
});

describe("actions sur Instagram", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("publie une réponse une seule fois, même si Instagram échoue", async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ error: { code: 1, message: "boom" } }), { status: 500 }));
    vi.stubGlobal("fetch", fetch);
    await expect(actOnComment("acc", "c1", { kind: "reply", message: "Merci !" })).rejects.toThrow("n’a pas publié la réponse");
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0] as unknown as [URL, RequestInit];
    expect(url.pathname).toMatch(/\/c1\/replies$/);
    expect(url.searchParams.get("message")).toBe("Merci !");
    expect(init.method).toBe("POST");
  });

  it("masque, réaffiche et supprime", async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ success: true })));
    vi.stubGlobal("fetch", fetch);
    await actOnComment("acc", "c1", { kind: "hide" });
    await actOnComment("acc", "c1", { kind: "unhide" });
    await actOnComment("acc", "c1", { kind: "delete" });
    const calls = fetch.mock.calls as unknown as Array<[URL, RequestInit]>;
    expect(calls.map(([url, init]) => [init.method, url.searchParams.get("hide")])).toEqual([["POST", "true"], ["POST", "false"], ["DELETE", null]]);
  });

  it("signale un compte connecté sans l’autorisation commentaires", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: { code: 10, message: "Application does not have permission for this action" } }), { status: 403 })));
    await expect(getCommentInbox("acc", true)).rejects.toMatchObject({ status: 403, reason: "permission" });
  });
});
