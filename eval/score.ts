import { FIELDS, type Kind, type Point } from "../src/lib/types";

/** One request, labelled by people. Every quote must be copied exactly from the message. */
export interface Labelled {
  id: string;
  hinglish?: boolean;
  message: string;
  /** What the client stated. "confirmed" is settled, "unclear" is vague or tentative. */
  points: { kind: Exclude<Kind, "vague">; status: "confirmed" | "unclear" | "flexible"; quote: string }[];
  vague: string[];
  /** Optional client replies, by kind. The log then also shows the score as if each one was approved. */
  replies?: Partial<Record<Kind, string>>;
}
/** One item as displayed by the system being tested. Positions are -1 when the quote is not in the message. */
export interface Shown { kind: Kind; status: string; start: number; end: number; quote: string }

export interface Counts {
  requests: number; shown: number; inventedQuotes: number;
  confirmed: number; wronglyConfirmed: number;
  stated: number; statedFound: number;
  vague: number; vagueFound: number;
  flags: number; flagsCorrect: number;
}
export const zero = (): Counts => ({ requests: 0, shown: 0, inventedQuotes: 0, confirmed: 0, wronglyConfirmed: 0, stated: 0, statedFound: 0, vague: 0, vagueFound: 0, flags: 0, flagsCorrect: 0 });

export function problems(r: Labelled): string[] {
  return [...r.points.map((p) => p.quote), ...r.vague].filter((q) => !q || !r.message.includes(q)).map((q) => `${r.id}: “${q}” is not in the message exactly as written`);
}

export const shownFrom = (points: Point[]): Shown[] =>
  points.filter((p) => p.evidence).map((p) => ({ kind: p.kind, status: p.status, start: p.evidence!.start, end: p.evidence!.end, quote: p.evidence!.text }));

export function scoreOne(r: Labelled, shown: Shown[]): { counts: Counts; mistakes: string[] } {
  const c = { ...zero(), requests: 1, shown: shown.length, stated: r.points.length, vague: r.vague.length };
  const mistakes: string[] = [];
  const at = (q: string) => ({ start: r.message.indexOf(q), end: r.message.indexOf(q) + q.length });
  const overlaps = (a: { start: number; end: number }, b: { start: number; end: number }) => a.start >= 0 && a.start < b.end && b.start < a.end;
  // Kinds that people could reasonably swap, such as a feature and a constraint, count as the same.
  const strict = (k: Kind) => (FIELDS as readonly string[]).includes(k) || k === "exclusion";
  const sameKind = (a: Kind, b: Kind) => a === b || (!strict(a) && !strict(b));

  for (const s of shown) {
    if (s.start < 0 || r.message.slice(s.start, s.end) !== s.quote) { c.inventedQuotes++; mistakes.push(`Invented quote: “${s.quote}”`); }
    if (s.status === "confirmed" || s.status === "flexible") {
      c.confirmed++;
      if (!r.points.some((p) => p.status !== "unclear" && sameKind(p.kind, s.kind) && overlaps(s, at(p.quote)))) {
        c.wronglyConfirmed++; mistakes.push(`Wrongly confirmed as ${s.kind}: “${s.quote}”`);
      }
    }
    if (s.status === "unclear") {
      c.flags++;
      if (r.vague.some((v) => overlaps(s, at(v))) || r.points.some((p) => p.status === "unclear" && overlaps(s, at(p.quote)))) c.flagsCorrect++;
      else mistakes.push(`Flagged without need: “${s.quote}”`);
    }
  }
  for (const p of r.points) {
    if (shown.some((s) => sameKind(p.kind, s.kind) && overlaps(s, at(p.quote)))) c.statedFound++;
    else mistakes.push(`Missed ${p.kind}: “${p.quote}”`);
  }
  for (const v of r.vague) {
    if (shown.some((s) => s.status === "unclear" && overlaps(s, at(v)))) c.vagueFound++;
    else mistakes.push(`Missed vague word: “${v}”`);
  }
  return { counts: c, mistakes };
}

export function add(a: Counts, b: Counts): Counts {
  return Object.fromEntries((Object.keys(a) as (keyof Counts)[]).map((k) => [k, a[k] + b[k]])) as unknown as Counts;
}

const share = (n: number, of: number) => (of === 0 ? "none to count" : `${n} of ${of} (${Math.round((100 * n) / of)}%)`);
export const ROWS: [string, string, (c: Counts) => string][] = [
  ["Displayed items with an invented quote", "0", (c) => `${c.inventedQuotes} of ${c.shown}`],
  ["Confirmed items that people did not label as settled", "0", (c) => `${c.wronglyConfirmed} of ${c.confirmed}`],
  ["Stated requirements found", "85% or more", (c) => share(c.statedFound, c.stated)],
  ["Vague terms found", "90% or more", (c) => share(c.vagueFound, c.vague)],
  ["Unclear flags that are correct", "75% or more", (c) => share(c.flagsCorrect, c.flags)],
];
