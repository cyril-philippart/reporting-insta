import { describe, expect, it } from "vitest";
import { bestCaptions } from "./caption";

describe("bestCaptions", () => {
  it("garde les 5 légendes les plus vues, en entier, sans les trop courtes", () => {
    const long = (n: number) => `Légende numéro ${n}\n\navec assez de texte pour servir de modèle.`;
    const posts = [
      { caption: "Trop court", views: 9999, interactions: 0 },
      ...[1, 2, 3, 4, 5, 6].map((n) => ({ caption: long(n), views: n * 100, interactions: 0 })),
      { caption: null, views: 5000, interactions: 0 },
    ];
    expect(bestCaptions(posts)).toEqual([long(6), long(5), long(4), long(3), long(2)]);
  });
});
