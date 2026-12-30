import { locate } from "./quote";
import { afterWithout, countsBack, findVague, formatMoney, hasSecondAmount, isCircular, isEarliest, isExcluded, isHedged, isNonAnswer, isOpinion, isQuestion, mentionsUnknown, onlyVague, parseDeadline, parseMoney, saysFlexible, saysUnknown, startsWithNo } from "./rules";
import { isField } from "./score";
import { budgetIn, neededIn, otherBudget, saysWhoSupplies, sentenceAt, supportsDeadline } from "./support";
import { EXTRAS, missing, TEMPLATES } from "./templates";
import { FIELDS, type Evidence, type Kind, type Point, type Proposal, type Status, type Template } from "./types";

type Verdict = Pick<Point, "status" | "reading" | "why" | "approvable">;
/** Notes about the client's first message stop applying once a point has a new answer. */
const FRESH = { picked: undefined, about: undefined, other: undefined, workedOut: undefined };
const verdict = (status: Status, reading: string, why: string, approvable = false): Verdict => ({ status, reading, why, approvable });

/** The wording rules. They run on the client's own words, whatever label the AI proposed. */
function judge(kind: Kind, source: string, start: number, end: number, reading: string, now: Date): Verdict {
  const words = source.slice(start, end);
  const timing = kind === "deadline";
  const money = kind === "budget";
  const date = timing ? parseDeadline(words, now) : null;
  const amount = money ? parseMoney(words, true) : null;
  const value = timing ? date?.reading : amount && formatMoney(amount);
  const settled = value || reading;

  if (isHedged(source, start, end)) return verdict("unclear", settled, "The wording is tentative, such as “maybe” or “if”.");
  if (isQuestion(source, kind, start, end)) return verdict("unclear", settled, "The client is asking, not deciding.");
  if (date?.past) return verdict("unclear", date.reading, "This date has already passed.");
  if (date?.dated && isEarliest(source.slice(0, start + date.start))) return verdict("unclear", "", "This is the earliest date, not the date it is needed by.");
  if (date?.other) return verdict("unclear", "", `Two dates are stated, and “${date.other}” does not match the other one. Ask which is right.`);
  if (amount && hasSecondAmount(words, amount)) return verdict("unclear", "", "More than one amount is stated. Ask for the total.");
  if (value) return verdict("confirmed", value, timing ? "A date or period is stated." : "An amount is stated.");
  if ((timing || money) && saysFlexible(words, kind)) {
    return verdict("flexible", timing ? "Flexible deadline" : "Open to quotes", "Deliberately left flexible.");
  }
  if (timing) return verdict("unclear", reading, "No date or period is stated.");
  if (money) return verdict("unclear", reading, "No amount or range is stated.");
  if (kind === "definitionOfDone" && isCircular(words)) return verdict("unclear", reading, "This does not say how anyone can tell. Ask what must work or be delivered.");
  if (kind === "definitionOfDone" && isOpinion(words)) return verdict("unclear", reading, "This is an opinion, so nobody can check it. Ask what must work or be delivered.");
  if (kind === "deliverable" ? onlyVague(words) : findVague(words).length > 0) return verdict("unclear", reading, "This word can mean different things.");
  return verdict("confirmed", reading, "Stated in the client’s words.");
}

/** The quote is real. This checks that it also answers the question, and lets a person decide when the AI and the rules differ. */
function supported(message: string, p: Proposal, point: Point, deliverable: string, now: Date): Point {
  const e = point.evidence!;
  if (point.workedOut) return point;
  // An unsure AI can still be right that a date is for an event, so those points are checked too.
  if (point.status !== "confirmed" && !(p.kind === "deadline" && point.approvable)) return point;
  if (p.kind === "deadline") {
    const date = parseDeadline(e.text, now);
    if (!date) return point;
    const s = supportsDeadline(message, e.start + date.start, e.start + date.end, deliverable, p.about);
    if (s.ok || (point.status !== "confirmed" && !s.about)) return point;
    const why = s.about === "event" ? "This may be the day of an event, not the day the work is needed."
      : s.about === "part" ? "This date may cover only part of the work." : "The words do not say that the work is needed by then.";
    return { ...point, status: "unclear", why, approvable: s.disagree, ...(s.about && { about: s.about }) };
  }
  if (p.kind === "contentOwner" && saysWhoSupplies(sentenceAt(message, e.start).text) !== (p.about === undefined || p.about === "supplier")) {
    return { ...point, status: "unclear", why: "It is not certain that these words say who provides the content.", approvable: true };
  }
  return point;
}
/** Neither the AI nor the rules think these words name a supplier, so the question stays open. */
const namesNobody = (message: string, p: Proposal, e: Evidence) => p.kind === "contentOwner" && p.about !== "supplier" && !saysWhoSupplies(sentenceAt(message, e.start).text);

function fromProposal(message: string, p: Proposal, evidence: Evidence, now: Date): Point {
  const { start, end } = evidence;
  const base = { id: isField(p.kind) ? p.kind : `${p.kind}-${start}-${end}`, evidence, added: null };
  if (isExcluded(message, start, end, !EXTRAS.includes(p.kind) && !(p.kind === "constraint" && startsWithNo(evidence.text)))) {
    return isField(p.kind)
      ? { ...base, kind: p.kind, ...verdict("unclear", p.reading, "The client says this is not wanted. Please check.") }
      : { ...base, id: `exclusion-${start}-${end}`, kind: "exclusion", ...verdict(evidence.match === "near" || afterWithout(message, start, end) || isHedged(message, start, end) ? "unclear" : "confirmed", p.reading, "The client says this is not needed.") };
  }
  const back = p.kind === "deadline" ? countsBack(message, start, end, now) : null;
  if (back) {
    const ahead = back.date !== null && back.date.getTime() >= new Date(now).setHours(0, 0, 0, 0);
    return { ...base, kind: p.kind, ...verdict("unclear", back.reading, !back.date ? "This counts back from a date that is not clear." : ahead ? `Worked out from “${back.from}”. Please check.` : `Counted back from “${back.from}”, this date has already passed.`, ahead), ...(ahead && { workedOut: back.reading }) };
  }
  const v = judge(p.kind, message, start, end, p.reading, now);
  if (v.status !== "unclear" && evidence.match === "near") return { ...base, kind: p.kind, ...v, status: "unclear", why: "Please check: the wording is close, not exact.", approvable: true };
  if (v.status !== "unclear" && p.proposedLabel === "unclear") return { ...base, kind: p.kind, ...v, status: "unclear", why: "Not certain. Please check the client’s words.", approvable: true };
  return { ...base, kind: p.kind, ...v };
}

/** When one field has several statements: a settled one wins, but two different settled ones conflict. */
function mergeField(candidates: Point[]): Point | null {
  const settled = candidates.filter((c) => c.status === "confirmed" || c.status === "flexible");
  const first = settled[0] ?? candidates.find((c) => c.workedOut) ?? candidates[0];
  if (!first) return null;
  const conflict = (first.kind === "deadline" || first.kind === "budget") && settled.find((c) => c.reading !== first.reading);
  return conflict
    ? { ...first, status: "unclear", approvable: false, other: conflict.evidence!.text, why: `The message also says “${conflict.evidence!.text}”. Ask which is right.` }
    : first;
}

export function buildPoints(message: string, proposals: Proposal[], template: Template, now: Date): { points: Point[]; rejected: number } {
  let rejected = 0;
  const found: Point[] = [];
  const deliverable = proposals.filter((p) => p.kind === "deliverable").map((p) => locate(message, p.quote)?.text ?? "").join(" and ");
  for (const p of proposals) {
    const evidence = locate(message, p.quote);
    if (!evidence) { rejected++; continue; }
    if (namesNobody(message, p, evidence)) continue;
    const point = supported(message, p, fromProposal(message, p, evidence, now), deliverable, now);
    if (isField(point.kind) || !found.some((f) => f.id === point.id)) found.push(point);
  }

  const vague = findVague(message);
  const evidenceAt = (start: number, end: number): Evidence => ({ source: "message", start, end, text: message.slice(start, end), match: "exact" });
  const fields = FIELDS.map((field): Point => {
    const merged = mergeField(found.filter((f) => f.kind === field));
    const second = merged?.kind === "budget" && merged.evidence && !merged.other ? otherBudget(message, merged.evidence.start, merged.evidence.end) : null;
    if (second) return { ...merged!, status: "unclear", approvable: false, other: second, why: `The message also says “${second}”. Ask which is right.` };
    if (merged) return merged;
    // The rules look too, so a missed date, amount or vague word is not reported as missing.
    if (field === "deadline" || field === "budget") {
      const money = field === "budget" ? parseMoney(message) : null;
      const hit = field === "deadline" ? parseDeadline(message, now) : money && { ...money, reading: formatMoney(money) };
      if (hit) {
        return { id: field, kind: field, evidence: evidenceAt(hit.start, hit.end), added: null,
          ...("past" in hit && hit.past ? verdict("unclear", hit.reading, "This date has already passed.")
            : verdict("unclear", hit.reading, "Found by the rules only. Please check.", !isHedged(message, hit.start, hit.end))) };
      }
      const term = vague.find((t) => t.about === field);
      if (term) {
        const e = evidenceAt(term.start, term.end);
        return { id: field, kind: field, evidence: e, added: null, ...judge(field, message, term.start, term.end, "", now) };
      }
    }
    return missing(field);
  });

  // A field holds one statement. Any other thing the client asked for is kept as its own point, never dropped.
  for (const p of proposals) {
    if (p.kind !== "deliverable" && p.kind !== "definitionOfDone" && p.kind !== "contentOwner") continue;
    const evidence = locate(message, p.quote);
    if (!evidence) continue;
    const taken = [...fields.filter((f) => f.kind === p.kind), ...found.filter((f) => !isField(f.kind))];
    if (taken.some((t) => t.evidence && t.evidence.start < evidence.end && evidence.start < t.evidence.end)) continue;
    found.push(fromProposal(message, { ...p, kind: p.kind === "deliverable" ? "feature" : "constraint" }, evidence, now));
  }

  // The client's answer will replace the deadline, so an event or part date is kept as its own point.
  // If the AI and the rules differ about what the date is for, nothing is noted as agreed.
  for (const dated of found.filter((f) => f.kind === "deadline" && f.about && f.evidence && !f.approvable)) {
    if (found.some((f) => !isField(f.kind) && f.evidence && f.evidence.start <= dated.evidence!.start && f.evidence.end >= dated.evidence!.end)) continue;
    const s = sentenceAt(message, dated.evidence!.start);
    found.push({ id: `constraint-${s.start}-${s.end}`, kind: "constraint", evidence: evidenceAt(s.start, s.end), added: null,
      ...verdict("confirmed", dated.about === "event" ? "An event date, not the deadline" : "A date for part of the work", "Stated in the client’s words.") });
  }

  // "Invoices to land there" means nothing alone, so the whole sentence is shown.
  const others = found.filter((f) => !isField(f.kind)).map((f) => {
    if (f.kind === "exclusion" || !f.evidence || !/\b(?:there|(?:in)?to (?:it|them|that|this))\W*$/i.test(f.evidence.text)) return f;
    const s = sentenceAt(message, f.evidence.start);
    return s.end >= f.evidence.end && s.text.split(/\s+/).length <= 30 ? { ...f, evidence: { ...f.evidence, start: s.start, end: s.end, text: s.text } } : f;
  });
  const extras = TEMPLATES[template].extras.filter((k) => !others.some((o) => o.kind === k)).map(missing);
  const flags = vague
    .filter((t) => {
      if (t.about !== "style") return false; // timing and price words belong to their own field
      return !others.some((o) => o.status === "unclear" && o.evidence && o.evidence.start < t.end && t.start < o.evidence.end);
    })
    .map((t): Point => ({ id: `vague-${t.start}`, kind: "vague", evidence: evidenceAt(t.start, t.end), added: null,
      ...verdict("unclear", "", "This word can mean different things.") }));

  const order: Kind[] = [...EXTRAS, "feature", "constraint", "style", "vague", "exclusion"];
  const rest = [...others, ...extras, ...flags].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || (a.evidence?.start ?? 0) - (b.evidence?.start ?? 0));
  return { points: [...fields, ...rest], rejected };
}

/** Reads one pasted reply. The result is only a suggestion until a person approves it. */
export function proposeAnswer(point: Point, reply: string, now: Date): Point | null {
  const text = reply.trim();
  if (!text) return null;
  const evidence: Evidence = { source: "reply", start: 0, end: text.length, text, match: "exact", reply: text };
  const v = judge(point.kind === "vague" ? "style" : point.kind, text, 0, text.length, "", now);
  const next = { ...point, evidence, added: null, ...FRESH };
  if (saysUnknown(text) && !v.reading) {
    return { ...next, ...verdict("dontknow", "Client does not know yet", "The client says they do not know.") };
  }
  if (isNonAnswer(text, point.kind)) return { ...next, ...verdict("unclear", v.reading, "This does not answer the question. Ask again.") };
  if (v.status === "confirmed" && mentionsUnknown(text)) return { ...next, ...v, status: "unclear", why: "Part of this answer is “I don’t know”. Please check.", approvable: true };
  return { ...next, ...v, why: v.status === "confirmed" ? "Stated in the client’s reply." : v.why };
}

/** Text typed by the person using the app. It never counts as the client's words. */
export function addByHand(point: Point, typed: string, now: Date): Point {
  const text = typed.trim();
  if (!text) return { ...point, ...missing(point.kind), ...FRESH, id: point.id, why: "Cleared by you." };
  const v = judge(point.kind === "vague" ? "style" : point.kind, text, 0, text.length, "", now);
  return { ...point, evidence: null, added: text, ...FRESH, ...v, why: v.status === "confirmed" ? "Added by you." : `Added by you. ${v.why}` };
}

export const approve = (p: Point): Point => p.approvable ? { ...p, status: "confirmed", approvable: false, workedOut: undefined, why: "Checked and approved by you." } : p;

export function mark(p: Point, status: "dontknow" | "flexible"): Point {
  if (status === "flexible" && p.kind !== "deadline" && p.kind !== "budget") return p;
  const label = status === "dontknow" ? "I don’t know" : p.kind === "deadline" ? "Flexible deadline" : "Open to quotes";
  return { ...p, status, reading: label, evidence: null, added: null, ...FRESH, approvable: false, why: "Marked by you." };
}


/** Other open questions that a reply seems to answer. It only points them out: each one still needs its own approval. */
export function alsoAnswers(point: Point, reply: string, points: Point[], now: Date): Kind[] {
  const open = (kind: Kind) => kind !== point.kind && points.some((p) => p.kind === kind && (p.status === "missing" || p.status === "unclear"));
  const found: Kind[] = [];
  if (open("deadline") && parseDeadline(reply, now)) found.push("deadline");
  if (open("budget") && parseMoney(reply)) found.push("budget");
  return found;
}

/** Agreed points that a reply to another question seems to change. It only warns: nothing agreed changes without a person. */
export function changedBy(point: Point, reply: string, points: Point[], now: Date): { point: Point; words: string }[] {
  const agreed = (kind: Kind) => points.find((p) => p.kind === kind && p.kind !== point.kind && (p.status === "confirmed" || p.status === "flexible"));
  const out: { point: Point; words: string }[] = [];
  const budget = agreed("budget");
  if (budget) {
    const was = parseMoney(budget.reading, true);
    const hit = budgetIn(reply).find(({ money }) => (was ? money.per === was.per && (money.low !== was.low || money.high !== was.high) : budget.status === "flexible"));
    if (hit) out.push({ point: budget, words: hit.words });
  }
  const deadline = agreed("deadline");
  if (deadline) {
    // The saved reading holds the full date. "Friday" would mean another day if it were read again next week.
    const was = parseDeadline(deadline.reading, now);
    const made = points.find((p) => p.kind === "deliverable");
    const hit = neededIn(reply, made?.added ?? made?.evidence?.text ?? "", now).find(({ date }) => {
      if (!was) return deadline.status === "flexible";
      // A date and a period such as "3 weeks" cannot be compared without knowing the first day.
      if (was.date && date.date) return was.date.toDateString() !== date.date.toDateString();
      return !was.date && !date.date && was.reading.toLowerCase() !== date.reading.toLowerCase();
    });
    if (hit) out.push({ point: deadline, words: hit.words });
  }
  return out;
}
