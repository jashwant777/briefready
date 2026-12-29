import type { Evidence } from "./types";

/** Starting value from the plan. To be tuned on the 24 tuning requests, not the held-back ones. */
export const NEAR_MATCH_CUTOFF = 0.85;

/** Longer quotes must match word for word. Comparing them loosely is slow and proves little. */
const NEAR_MATCH_WORDS = 20;

const WORD = /[\p{L}\p{N}\p{M}₹$€£]/u;

interface Normalised { text: string; start: number[]; end: number[] }

/** Lower-cases, turns punctuation and spacing into single spaces, and remembers original positions. */
export function normalise(input: string): Normalised {
  let text = "";
  const start: number[] = [];
  const end: number[] = [];
  let i = 0;
  for (const ch of input) {
    const next = i + ch.length;
    if (WORD.test(ch)) {
      for (const unit of ch.normalize("NFKC").toLowerCase()) {
        for (let k = 0; k < unit.length; k++) { start.push(i); end.push(next); }
        text += unit;
      }
    } else if (/['’]/.test(ch) && WORD.test(input[i - 1] ?? "") && WORD.test(input[next] ?? "")) {
      // "don't", "don’t" and "dont" are the same words
    } else if (text !== "" && !text.endsWith(" ")) {
      text += " "; start.push(i); end.push(next);
    }
    i = next;
  }
  if (text.endsWith(" ")) { text = text.slice(0, -1); start.pop(); end.pop(); }
  return { text, start, end };
}

function findWhole(haystack: string, needle: string): number {
  for (let at = haystack.indexOf(needle); at !== -1; at = haystack.indexOf(needle, at + 1)) {
    const before = at === 0 || !WORD.test(haystack[at - 1]!) || !WORD.test(needle[0]!);
    const after = at + needle.length;
    const ends = after === haystack.length || !WORD.test(haystack[after]!) || !WORD.test(needle.at(-1)!);
    if (before && ends) return at;
  }
  return -1;
}

/** Edit distance, or `max + 1` as soon as it must be larger. Stopping early keeps long messages fast. */
function distance(a: string, b: string, max: number): number {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    if (Math.min(...next) > max) return max + 1;
    row = next;
  }
  return row[b.length]!;
}

/** Words that change the meaning if they differ, however similar the spelling is. */
const critical = (s: string) =>
  s.split(" ").filter((w) => /\p{N}|^(no|not|never|without|dont|doesnt|wont|cant|nahi|mat|maybe|if)$/u.test(w)).join(" ");

/**
 * Finds the AI's quote in the client's text and returns the client's own characters.
 * The AI's wording is only a search key. No match means the suggestion is rejected.
 */
export function locate(source: string, quote: string, from: Evidence["source"] = "message"): Evidence | null {
  const q = quote.trim();
  const nq = normalise(q);
  // One letter proves nothing.
  if (nq.text.length < 2) return null;
  const cut = (start: number, end: number, match: Evidence["match"]): Evidence =>
    ({ source: from, start, end, text: source.slice(start, end), match });

  const exact = findWhole(source, q);
  if (exact !== -1) return cut(exact, exact + q.length, "exact");

  const ns = normalise(source);
  const at = findWhole(ns.text, nq.text);
  if (at !== -1) return cut(ns.start[at]!, ns.end[at + nq.text.length - 1]!, "normalised");

  // Near match: compare the quote with every run of words of about the same length.
  const words = [...ns.text.matchAll(/\S+/g)].map((m) => ({ s: m.index, e: m.index + m[0].length }));
  const n = nq.text.split(" ").length;
  if (n > NEAR_MATCH_WORDS) return null;
  const wanted = critical(nq.text);
  let best: { s: number; e: number; score: number } | null = null;
  for (let size = Math.max(1, n - 1); size <= n + 1; size++) {
    for (let w = 0; w + size <= words.length; w++) {
      const s = words[w]!.s, e = words[w + size - 1]!.e;
      const longest = Math.max(e - s, nq.text.length);
      if (Math.abs(e - s - nq.text.length) / longest > 1 - NEAR_MATCH_CUTOFF) continue;
      const candidate = ns.text.slice(s, e);
      const allowed = Math.floor((1 - (best?.score ?? NEAR_MATCH_CUTOFF)) * longest + 1e-9);
      const changes = distance(candidate, nq.text, allowed);
      if (changes > allowed || critical(candidate) !== wanted) continue;
      const score = 1 - changes / longest;
      if (score >= NEAR_MATCH_CUTOFF && (!best || score > best.score)) best = { s, e, score };
    }
  }
  return best ? cut(ns.start[best.s]!, ns.end[best.e - 1]!, "near") : null;
}
