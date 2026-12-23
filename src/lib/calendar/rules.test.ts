import { describe, expect, it } from "vitest";
import { fullCaption, parseHashtags, postProblems, sniffMime } from "./rules";

const image = { kind: "image" as const };
const video = { kind: "video" as const };

describe("parseHashtags", () => {
  it("ajoute le #, sépare les mots et retire les doublons", () => {
    expect(parseHashtags("#noel, fetes  #Noel;#paris")).toEqual(["#noel", "#fetes", "#paris"]);
  });

  it("garde les accents et retire la ponctuation", () => {
    expect(parseHashtags("#fêtes! ##boucherie.")).toEqual(["#fêtes", "#boucherie"]);
  });
});

describe("fullCaption", () => {
  it("place les hashtags dans un paragraphe à part", () => {
    expect(fullCaption("Bonnes fêtes ", "noel paris")).toBe("Bonnes fêtes\n\n#noel #paris");
    expect(fullCaption("", "noel")).toBe("#noel");
  });
});

describe("postProblems", () => {
  it("accepte une publication avec une photo", () => {
    expect(postProblems({ format: "Publication", caption: "", hashtags: "", media: [image] })).toEqual([]);
  });

  it("refuse un reel sans vidéo et un carrousel d’un seul visuel", () => {
    expect(postProblems({ format: "Reel", caption: "", hashtags: "", media: [image] })).toHaveLength(1);
    expect(postProblems({ format: "Carrousel", caption: "", hashtags: "", media: [image] })).toHaveLength(1);
    expect(postProblems({ format: "Carrousel", caption: "", hashtags: "", media: [image, video] })).toEqual([]);
  });

  it("limite la légende et le nombre de hashtags", () => {
    const tags = Array.from({ length: 31 }, (_, index) => `tag${index}`).join(" ");
    expect(postProblems({ format: "Publication", caption: "x".repeat(2300), hashtags: tags, media: [image] })).toHaveLength(2);
  });
});

describe("sniffMime", () => {
  it("reconnaît JPEG, PNG, MP4 et MOV à leurs premiers octets", () => {
    expect(sniffMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]))).toBe("image/png");
    const box = (brand: string) => new Uint8Array([0, 0, 0, 0x20, ...Buffer.from(`ftyp${brand}`)]);
    expect(sniffMime(box("isom"))).toBe("video/mp4");
    expect(sniffMime(box("qt  "))).toBe("video/quicktime");
    expect(sniffMime(new Uint8Array([0x25, 0x50, 0x44, 0x46]))).toBeNull();
  });
});
