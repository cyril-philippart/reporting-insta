/**
 * Splits an idea written as "Intro : 1) first slide ; 2) second slide. Closing note." into its
 * parts, so a carousel's slides (or a reel's shots) read as a list. Anything that is not a
 * numbered sequence starting at 1, with at least two steps, is left as plain text.
 */
export type IdeaParts = { intro: string; steps: string[]; outro: string };

const MARKER = /(^|\s)(\d{1,2})\)\s*/g;

export function ideaParts(idea: string): IdeaParts {
  const text = idea.trim();
  const markers = [...text.matchAll(MARKER)].map((match) => ({
    number: Number(match[2]),
    start: (match.index ?? 0) + match[1].length,
    end: (match.index ?? 0) + match[0].length,
  }));
  const sequential = markers.length >= 2 && markers.every((marker, index) => marker.number === index + 1);
  if (!sequential) return { intro: text, steps: [], outro: "" };

  const clean = (part: string) => part.trim().replace(/\s*[;,]$/, "").trim();
  const intro = clean(text.slice(0, markers[0].start)).replace(/\s*:$/, "");
  const steps = markers.map((marker, index) => clean(text.slice(marker.end, markers[index + 1]?.start ?? text.length)));
  // A sentence after the last step ("… image de clôture. Utiliser des photos réelles.") is a note.
  let outro = "";
  const last = steps[steps.length - 1];
  const split = last.search(/\.\s+(?=[A-ZÀ-ÖØ-Þ])/);
  if (split > 0) {
    steps[steps.length - 1] = last.slice(0, split);
    outro = last.slice(split + 1).trim();
  }
  return { intro, steps: steps.map((step) => step.replace(/\.$/, "")), outro };
}

/** The AI sometimes writes "\n" as two characters: real line breaks instead. */
export function lineBreaks(text: string) {
  return text.replace(/\\n/g, "\n");
}
