import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { aiSettings, askForJson } from "../src/lib/ai";
import { compare } from "../src/lib/compare";
import { extract } from "../src/lib/extract";
import { buildPoints, proposeAnswer } from "../src/lib/label";
import { detectTemplate } from "../src/lib/rules";
import { rulesOnlyProposals } from "../src/lib/rulesOnly";
import { gate, readiness, statusesOf } from "../src/lib/score";
import type { Point, Proposal } from "../src/lib/types";
import { add, problems, ROWS, scoreOne, shownFrom, zero, type Counts, type Labelled, type Shown } from "./score";

const SETS = ["practice", "tuning", "held-back"];
const set = process.argv[2] ?? "practice";
const stop = (message: string): never => { console.error(message); process.exit(1); };
if (!SETS.includes(set)) stop(`Choose one of: ${SETS.join(", ")}`);
// Set before the settings file is read, because that file never replaces a value that is already set.
for (const [flag, name] of [["--model", "BRIEFREADY_MODEL"], ["--reasoning", "BRIEFREADY_REASONING"]] as const) {
  const at = process.argv.indexOf(flag);
  if (at > 0) process.env[name] = process.argv[at + 1] ?? stop(`${flag} needs a value`);
}
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const file = path.join("eval", `${set}.json`);
if (!existsSync(file)) stop(`${file} does not exist yet. See eval/README.md for the format.`);
const requests: Labelled[] = JSON.parse(readFileSync(file, "utf8"));
const bad = requests.flatMap(problems);
if (bad.length) stop(`Fix these labels first:\n${bad.join("\n")}`);
if (process.argv.includes("--check")) { console.log(`${requests.length} requests, labels are well formed.`); process.exit(0); }
const ai = aiSettings();
// Error rates must describe one model, so the backup is switched off here, except with --two.
/** Compares one AI with two on the same first reading, so chance differences between runs do not count. */
const two = process.argv.includes("--two");
if (two && !ai.backup.apiKey) stop(`Add ${ai.backup.keyName} to .env.local first. --two needs both services.`);
if (two) process.env.BRIEFREADY_SECOND_READER = "on"; else process.env[ai.backup.keyName] = "";
if (!ai.apiKey) stop(`Add ${ai.keyName} to .env.local first. This run calls the AI twice for each request and uses credits.`);

// Calls start at an even pace, so a run stays under the free plan's limit for each minute.
let next = 0;
async function turn() {
  const at = Math.max(Date.now(), next);
  next = at + 60_000 / (two ? 6 : ai.perMinute);
  await new Promise((r) => setTimeout(r, at - Date.now()));
}
const Plain = z.object({ items: z.array(z.object({
  kind: z.enum(["deliverable", "deadline", "budget", "definitionOfDone", "contentOwner", "pages", "hosting", "feature", "constraint", "style", "exclusion"]),
  status: z.enum(["confirmed", "unclear"]), quote: z.string(),
})) });

/** The comparison: a plain prompt with the same model and none of our checks. */
async function plain(message: string): Promise<Shown[]> {
  const { data } = await askForJson(Plain, [
    { role: "user", content: `List the requirements in this client message. Mark each as confirmed or unclear, and quote the client's words.\n\n${message}` },
  ]);
  return data.items.map((i) => {
    const start = i.quote ? message.indexOf(i.quote) : -1;
    return { ...i, start, end: start < 0 ? -1 : start + i.quote.length };
  });
}
/** One line of the log for each request. It never holds the message itself. */
const log = new Map<string, Record<string, unknown>>();
function record(r: Labelled, path: "ai" | "word rules", proposals: Proposal[]): Point[] {
  const now = new Date();
  const template = detectTemplate(r.message);
  const { points, rejected } = buildPoints(r.message, proposals, template, now);
  const scored = (p: Point[]) => ({ score: readiness(statusesOf(p)), label: gate(statusesOf(p)) });
  const replied = points.map((p) => { const text = r.replies?.[p.kind]; return text ? proposeAnswer(p, text, now) ?? p : p; });
  log.set(r.id, { id: r.id, language: r.hinglish ? "Hinglish" : "English", projectType: template, path,
    quotesProposed: proposals.length, quotesVerified: proposals.length - rejected, quotesRejected: rejected,
    beforeReplies: scored(points), afterReplies: r.replies ? scored(replied) : null });
  return points;
}
async function ours(r: Labelled): Promise<Shown[]> {
  try { return shownFrom(record(r, "ai", (await extract(r.message, detectTemplate(r.message))).proposals)); } catch (e) {
    record(r, "word rules", rulesOnlyProposals(r.message)); // what a person would have seen
    throw e;
  }
}

const readings = new Map<string, ReturnType<typeof extract>>();
let alone = 0;
const pair = (r: Labelled) => { if (!readings.has(r.id)) readings.set(r.id, extract(r.message, detectTemplate(r.message))); return readings.get(r.id)!; };
async function twoAIs(r: Labelled): Promise<Shown[]> {
  const { proposals, second } = await pair(r);
  const points = record(r, "ai", proposals);
  if (!second) { alone++; return shownFrom(points); }
  return shownFrom(compare(points, buildPoints(r.message, second, detectTemplate(r.message), new Date()).points).points);
}
const oneAI = async (r: Labelled) => shownFrom(buildPoints(r.message, (await pair(r)).proposals, detectTemplate(r.message), new Date()).points);

type Row = { id: string; hinglish: boolean; counts: Counts | null; mistakes: string[]; seconds: number };
async function runAll(name: string, read: (r: Labelled) => Promise<Shown[]>): Promise<Row[]> {
  const rows: Row[] = [];
  const queue = [...requests];
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let r = queue.shift(); r; r = queue.shift()) {
      await turn();
      const started = Date.now();
      const about = () => ({ id: r.id, hinglish: !!r.hinglish, seconds: (Date.now() - started) / 1000 });
      try { const shown = await read(r); rows.push({ ...about(), ...scoreOne(r, shown) }); }
      catch (e) { rows.push({ ...about(), counts: null, mistakes: [`Failed: ${e instanceof Error ? e.message : e}`] }); }
      console.log(`${name}: ${rows.length} of ${requests.length}`);
    }
  }));
  return rows.sort((a, b) => a.id.localeCompare(b.id));
}

const [NAME_A, NAME_B] = two ? ["Two AIs", "One AI"] : ["BriefReady", "Plain prompt"];
// With --two the second column reuses the same readings, so it runs afterwards and makes no calls.
const [a, b] = two ? [await runAll(NAME_A, twoAIs), await runAll(NAME_B, oneAI)]
  : await Promise.all([runAll(NAME_A, ours), runAll(NAME_B, (r) => plain(r.message))]);
const total = (rows: Row[]) => rows.reduce((sum, r) => (r.counts ? add(sum, r.counts) : sum), zero());
const table = (heading: string, x: Row[], y: Row[]) => [
  `\n## ${heading}\n`, `| Measure | Target | ${NAME_A} | ${NAME_B} |`, "| --- | --- | --- | --- |",
  ...ROWS.map(([name, target, show]) => `| ${name} | ${target} | ${show(total(x))} | ${show(total(y))} |`),
  `| Slowest request | 10 s or less | ${Math.max(...x.map((r) => r.seconds)).toFixed(1)} s | ${Math.max(...y.map((r) => r.seconds)).toFixed(1)} s |`,
  `| Requests that failed | 0 | ${x.filter((r) => !r.counts).length} of ${x.length} | ${y.filter((r) => !r.counts).length} of ${y.length} |`,
];
const report = [
  `# Results: ${set} set`, "", `${requests.length} requests, model ${ai.model} on ${ai.name}, reasoning ${ai.reasoning}, run ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC.`,
  "Failed requests are left out of the other rows. A small set cannot prove an error rate.",
  ...(two ? [`Second reader: ${ai.backup.model} on ${ai.backup.name}. ${alone} of ${requests.length} requests had no second reading.`] : []),
  ...table("All requests", a, b),
  ...(a.some((r) => r.hinglish) ? table("Hinglish only", a.filter((r) => r.hinglish), b.filter((r) => r.hinglish)) : []),
  `\n## ${NAME_A} mistakes\n`, ...a.filter((r) => r.mistakes.length).flatMap((r) => [`- ${r.id}`, ...r.mistakes.map((m) => `  - ${m}`)]),
  ...(two ? [`\n## ${NAME_B} mistakes\n`, ...b.filter((r) => r.mistakes.length).flatMap((r) => [`- ${r.id}`, ...r.mistakes.map((m) => `  - ${m}`)])] : []),
].join("\n");
const output = path.join("eval", `results-${set}-${two ? "two-ais" : ai.model.replace(/[^\w.-]/g, "-")}.md`);
writeFileSync(output, report + "\n");
const requestLog = a.map((r) => ({ ...log.get(r.id), seconds: r.seconds, counts: r.counts, mistakes: r.mistakes }));
writeFileSync(output.replace(/\.md$/, ".json"), JSON.stringify({ set, model: ai.model, provider: ai.name, run: new Date().toISOString(), requests: requestLog }, null, 2) + "\n");
console.log(`\n${report}\n\nSaved to ${output}, with a log of each request in the .json file beside it.`);
