import { isField } from "./score";
import type { Point } from "./types";

// Two AIs make different mistakes. Where their readings of a key decision differ, a person is asked. Neither AI wins.

const settled = (p: Point) => p.status === "confirmed" || p.status === "flexible";
const timed = (p: Point) => p.kind === "deadline" || p.kind === "budget";
const sameWords = (a: Point, b: Point) => !!a.evidence && !!b.evidence && a.evidence.start < b.evidence.end && b.evidence.start < a.evidence.end;
/** "In 30 days, about 30 January 2027" and "30 days, about 30 January 2027" are the same day. */
const value = (p: Point) => p.reading.split(", about ").at(-1);
/** Dates and amounts are compared by the value that code worked out. Everything else by the client's words. */
const agrees = (a: Point, b: Point) => a.status === b.status && (timed(a) ? a.status === "flexible" || value(a) === value(b) : sameWords(a, b));

/** Checks the first reading against the second. It can only turn a settled key decision into a question, so the score never goes up. */
export function compare(points: Point[], second: Point[]): { points: Point[]; differed: number } {
  let differed = 0;
  const out = points.map((p): Point => {
    if (!isField(p.kind) || !settled(p)) return p;
    const q = second.find((s) => s.kind === p.kind);
    if (q && settled(q) && agrees(p, q)) return p;
    differed++;
    // Two different dates or amounts, both in the client's words: the client is asked which is right.
    if (q?.evidence && settled(q) && timed(p) && !sameWords(p, q)) {
      return { ...p, status: "unclear", approvable: false, other: q.evidence.text, why: `The message also says “${q.evidence.text}”. Ask which is right.` };
    }
    return { ...p, status: "unclear", approvable: true, why: "Two AI readings of this differ. Please check the client’s words." };
  });
  return { points: out, differed };
}
