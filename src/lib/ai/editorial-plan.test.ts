import { describe, expect, it } from "vitest";
import { cleanPlan, withoutReferences, plannableDays } from "./editorial-plan";

describe("plannableDays", () => {
  it("liste les jours restants du mois avec leur jour de la semaine", () => {
    const days = plannableDays("2027-01", "2027-01-29");
    expect(days).toEqual(["2027-01-29 (vendredi)", "2027-01-30 (samedi)", "2027-01-31 (dimanche)"]);
    expect(plannableDays("2026-12", "2027-01-01")).toEqual([]);
  });
});

describe("cleanPlan", () => {
  const request = { month: "2027-01", counts: { feed: 0, reels: 2, stories: 0 }, from: "2027-01-10" };
  const post = (date: string, extra: Record<string, unknown> = {}) => ({
    date,
    time: "18:30",
    format: "Reel",
    title: "Coulisses",
    idea: "Plans de découpe",
    caption: "Une légende",
    hashtags: ["boucherie", "#paris", "boucherie"],
    why: "Les reels font 2× plus de vues",
    ...extra,
  });

  it("écarte les jours passés, hors du mois, en double, et les formats inconnus", () => {
    const plan = cleanPlan(
      {
        analysis: { works: ["Les reels"], weaker: [], recommendations: ["Publier le jeudi"] },
        posts: [post("2027-01-05"), post("2027-02-01"), post("2027-01-12"), post("2027-01-12"), post("2027-01-14", { format: "Story" }), post("2027-01-15", { time: "25:00" })],
      },
      request,
    );
    expect(plan.posts.map((item) => item.date)).toEqual(["2027-01-12", "2027-01-15"]);
    expect(plan.posts[1].time).toBe("12:00");
    expect(plan.posts[0].hashtags).toBe("#boucherie #paris");
    expect(plan.analysis.works).toEqual(["Les reels"]);
  });

  it("ne dépasse pas le nombre demandé pour chaque type", () => {
    const plan = cleanPlan({ posts: [post("2027-01-20"), post("2027-01-11"), post("2027-01-13")] }, request);
    expect(plan.posts.map((item) => item.date)).toEqual(["2027-01-11", "2027-01-20"]);
  });

  it("accepte une story le jour d’un post, sans hashtags, mais pas deux posts ni deux stories le même jour", () => {
    const plan = cleanPlan(
      {
        posts: [
          post("2027-01-12", { format: "Carrousel" }),
          post("2027-01-12", { format: "Story", caption: "Sondage : bleu ou vert ?" }),
          post("2027-01-12", { format: "Reel" }),
          post("2027-01-12", { format: "Story" }),
          post("2027-01-13", { format: "Publication" }),
        ],
      },
      { ...request, counts: { feed: 2, reels: 1, stories: 2 } },
    );
    expect(plan.posts.map((item) => `${item.date} ${item.format}`)).toEqual(["2027-01-12 Carrousel", "2027-01-12 Story", "2027-01-13 Publication"]);
    expect(plan.posts[1].hashtags).toBe("");
  });

  it("remplace les références d’exemples par les posts du compte et ignore les inconnues", () => {
    const refs = { P1: "111", P2: "222", P3: "333", P4: "444" };
    const plan = cleanPlan({ posts: [{ ...post("2027-01-11"), examples: ["p2", "P9", "P2", "P1", "P3", "P4"] }] }, request, refs);
    expect(plan.posts[0].examples).toEqual(["222", "111", "333"]);
  });

  it("retire des textes les phrases qui citent les références d’exemples", () => {
    expect(withoutReferences("Reel en trois temps : esquisses puis rendu. Références visuelles : P7 pour l’identité, P36 pour la signature.")).toBe(
      "Reel en trois temps : esquisses puis rendu.",
    );
    expect(withoutReferences("Montrer le PDG en atelier. 1) plan large ; 2) détail.")).toBe("Montrer le PDG en atelier. 1) plan large ; 2) détail.");
  });
});
