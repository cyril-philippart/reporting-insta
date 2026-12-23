import { describe, expect, it } from "vitest";
import { daysInclusive, followersCaption, formatDayMonth, formatPeriodLabel, listDays, monthToDate, previousPeriod, validateInsightsPeriod } from "./dates";

describe("périodes", () => {
  it("compte les bornes inclusivement", () => expect(daysInclusive("2026-09-01", "2026-09-07")).toBe(7));
  it("produit chaque journée sans dépendre du fuseau local", () => expect(listDays("2026-09-29", "2026-10-01")).toEqual(["2026-09-29", "2026-09-30", "2026-10-01"]));
  it("calcule la période précédente de même durée", () => expect(previousPeriod("2026-09-08", "2026-09-14")).toEqual({ start: "2026-09-01", end: "2026-09-07" }));
  it("accepte une période ancienne et longue", () => expect(validateInsightsPeriod("2026-01-01", "2026-09-30", "2026-12-02").count).toBe(273));
  it("rejette une période inversée", () => expect(() => validateInsightsPeriod("2026-09-30", "2026-09-01", "2026-12-02")).toThrow(/précéder/));
  it("rejette une fin dans le futur", () => expect(() => validateInsightsPeriod("2026-11-01", "2026-12-10", "2026-12-02")).toThrow(/futur/));
});

describe("formatPeriodLabel", () => {
  it("formate une date sans l'annee", () => {
    expect(formatDayMonth("2026-09-30")).toBe("30 septembre");
  });
  it("affiche le mois et l'annee pour une periode dans un meme mois", () => {
    expect(formatPeriodLabel("2026-09-01", "2026-09-30")).toBe("Septembre 2026");
  });

  it("affiche les dates pour une periode sur deux mois", () => {
    expect(formatPeriodLabel("2026-08-28", "2026-09-03")).toBe("Du 28 août 2026 au 3 septembre 2026");
  });
});

describe("mois en cours", () => {
  it("compare aux mêmes jours du mois précédent", () =>
    expect(monthToDate("2026-12-16")).toEqual({ start: "2026-12-01", end: "2026-12-16", previousStart: "2026-11-01", previousEnd: "2026-11-16" }));
  it("s’arrête au dernier jour d’un mois plus court", () =>
    expect(monthToDate("2027-03-31")).toMatchObject({ previousStart: "2027-02-01", previousEnd: "2027-02-28" }));
  it("passe d’une année à l’autre en janvier", () =>
    expect(monthToDate("2027-01-05")).toMatchObject({ previousStart: "2026-12-01", previousEnd: "2026-12-05" }));
});

describe("followersCaption", () => {
  it("date le nombre à la fin de la période", () => expect(followersCaption({ end: "2026-10-31" }, "2026-10-31")).toBe("Total au 31 octobre"));
  it("date au jour même une période en cours", () => expect(followersCaption({ end: "2026-12-31" }, "2026-12-23")).toBe("Total au 23 décembre"));
  it("signale le nombre actuel faute d’historique", () =>
    expect(followersCaption({ end: "2026-10-31" }, "2026-12-23")).toBe("Nombre actuel, au 23 décembre (historique indisponible)"));
  it("garde la fin de période pour un ancien rapport", () => expect(followersCaption({ end: "2026-10-31" })).toBe("Total au 31 octobre"));
});
