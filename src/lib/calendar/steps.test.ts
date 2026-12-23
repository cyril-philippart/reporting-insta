import { describe, expect, it } from "vitest";
import { ideaParts, lineBreaks } from "./steps";

describe("ideaParts", () => {
  it("splits numbered slides into a list", () => {
    expect(
      ideaParts("Carrousel de reportage : 1) vue d’ensemble du lieu ; 2) détail de la mise en scène ; 3) image de clôture. Utiliser des images réelles."),
    ).toEqual({
      intro: "Carrousel de reportage",
      steps: ["vue d’ensemble du lieu", "détail de la mise en scène", "image de clôture"],
      outro: "Utiliser des images réelles.",
    });
  });

  it("works without an intro or a closing note", () => {
    expect(ideaParts("1) le brief, 2) les esquisses, 3) le rendu final")).toEqual({
      intro: "",
      steps: ["le brief", "les esquisses", "le rendu final"],
      outro: "",
    });
  });

  it("leaves plain text alone", () => {
    expect(ideaParts("Montrer l’atelier en lumière du matin.")).toEqual({ intro: "Montrer l’atelier en lumière du matin.", steps: [], outro: "" });
    // A lone number or a sequence that does not start at 1 is not a list.
    expect(ideaParts("Teaser 2) de la série").steps).toEqual([]);
    expect(ideaParts("Slides 2) a 3) b").steps).toEqual([]);
  });
});

describe("lineBreaks", () => {
  it("remplace les « \\n » écrits en toutes lettres par de vrais retours à la ligne", () => {
    expect(lineBreaks("Accroche.\\nSuite")).toBe("Accroche.\nSuite");
  });
});
