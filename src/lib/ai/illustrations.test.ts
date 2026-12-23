import { describe, expect, it } from "vitest";
import { cleanQueries, fallbackQuery, pickPhoto, type StockPhoto } from "./illustrations";
import { illustrationsOf, withUtm } from "../calendar/plan-illustrations";

const photo = (photoId: string): StockPhoto => ({ photoId, photographer: "A", photographerUrl: "", url: "", src: "", downloadLocation: "" });

describe("photos d’illustration", () => {
  it("garde une requête par visuel et complète avec le texte du visuel", () => {
    expect(cleanQueries(["  coffee   terrace morning ", 3], ["café en terrasse", "Logo, sur fond neutre."])).toEqual([
      { query: "coffee terrace morning", english: true },
      { query: "Logo sur fond neutre", english: false },
    ]);
  });

  it("raccourcit la requête de secours", () => {
    expect(fallbackQuery("« Les mains de l’artisan » qui façonnent la pièce, lumière du matin")).toBe("Les mains de l’artisan qui façonnent");
  });

  it("ne réutilise pas une photo du même post et préfère celles jamais montrées", () => {
    const photos = [photo("a"), photo("b"), photo("c")];
    expect(pickPhoto(photos, new Set(["a"]), new Set(["b"]), () => 0)?.photoId).toBe("c");
    expect(pickPhoto(photos, new Set(["a", "c"]), new Set(["b"]), () => 0)?.photoId).toBe("b");
    expect(pickPhoto(photos, new Set(["a", "b", "c"]), new Set(), () => 0)).toBeNull();
  });

  it("ignore les entrées d’un ancien format", () => {
    const good = { photoId: "x", src: "https://images.unsplash.com/x", url: "u", photographer: "B", photographerUrl: "p" };
    const plan = { illustrations: { "2027-01-05": ["abc", good] } } as never;
    expect(illustrationsOf(plan, "2027-01-05")).toEqual([good]);
    expect(illustrationsOf(null, "2027-01-05")).toEqual([]);
  });

  it("ajoute la provenance demandée par Unsplash aux liens", () => {
    expect(withUtm("https://unsplash.com/@a")).toBe("https://unsplash.com/@a?utm_source=cynes_reporting&utm_medium=referral");
    expect(withUtm("https://unsplash.com/?x=1")).toContain("?x=1&utm_source=");
  });
});
