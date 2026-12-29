import type { Point } from "./types";

export interface Piece { text: string; point: Point | null }

/** Splits the client's message so that every quoted run of words can be marked. The selected point wins an overlap, then the shorter quote. */
export function pieces(message: string, points: Point[], selected?: string | null): Piece[] {
  const quoted = points
    .filter((p) => p.evidence?.source === "message" && p.evidence.end <= message.length)
    .sort((a, b) => Number(b.id === selected) - Number(a.id === selected) || (a.evidence!.end - a.evidence!.start) - (b.evidence!.end - b.evidence!.start));
  const cuts = [...new Set([0, message.length, ...quoted.flatMap((p) => [p.evidence!.start, p.evidence!.end])])].sort((a, b) => a - b);
  const out: Piece[] = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const [from, to] = [cuts[i]!, cuts[i + 1]!];
    const point = quoted.find((p) => p.evidence!.start <= from && to <= p.evidence!.end) ?? null;
    const last = out.at(-1);
    if (last && last.point === point) last.text += message.slice(from, to);
    else out.push({ text: message.slice(from, to), point });
  }
  return out;
}
