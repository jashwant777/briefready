import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { DEFAULT_MODEL, extract } from "../src/lib/extract";
import { buildPoints } from "../src/lib/label";
import { detectTemplate } from "../src/lib/rules";
import { add, problems, ROWS, scoreOne, shownFrom, zero, type Counts, type Labelled, type Shown } from "./score";

const SETS = ["practice", "tuning", "held-back"];
const set = process.argv[2] ?? "practice";
const stop = (message: string): never => { console.error(message); process.exit(1); };
if (!SETS.includes(set)) stop(`Choose one of: ${SETS.join(", ")}`);
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const file = path.join("eval", `${set}.json`);
if (!existsSync(file)) stop(`${file} does not exist yet. See eval/README.md for the format.`);
const requests: Labelled[] = JSON.parse(readFileSync(file, "utf8"));
const bad = requests.flatMap(problems);
if (bad.length) stop(`Fix these labels first:\n${bad.join("\n")}`);
if (process.argv.includes("--check")) { console.log(`${requests.length} requests, labels are well formed.`); process.exit(0); }
if (!process.env.ANTHROPIC_API_KEY) stop("Add ANTHROPIC_API_KEY to .env.local first. This run calls the AI twice for each request and costs money.");

const model = process.env.BRIEFREADY_MODEL || DEFAULT_MODEL;
const Plain = z.object({ items: z.array(z.object({
  kind: z.enum(["deliverable", "deadline", "budget", "definitionOfDone", "contentOwner", "pages", "hosting", "feature", "constraint", "style", "exclusion"]),
  status: z.enum(["confirmed", "unclear"]), quote: z.string(),
})) });

/** The comparison: a plain prompt with the same model and none of our checks. */
async function plain(message: string): Promise<Shown[]> {
  const res = await new Anthropic({ maxRetries: 1, timeout: 30_000 }).messages.parse({
    model, max_tokens: 8000,
    messages: [{ role: "user", content: `List the requirements in this client message. Mark each as confirmed or unclear, and quote the client's words.\n\n${message}` }],
    output_config: { effort: "low", format: zodOutputFormat(Plain) },
  });
  if (res.stop_reason !== "end_turn" || !res.parsed_output) throw new Error(`No usable output: ${res.stop_reason}`);
  return res.parsed_output.items.map((i) => {
    const start = i.quote ? message.indexOf(i.quote) : -1;
    return { ...i, start, end: start < 0 ? -1 : start + i.quote.length };
  });
}
async function ours(r: Labelled): Promise<Shown[]> {
  const { proposals } = await extract(r.message);
  return shownFrom(buildPoints(r.message, proposals, detectTemplate(r.message), new Date()).points);
}

type Row = { id: string; hinglish: boolean; counts: Counts | null; mistakes: string[] };
async function runAll(name: string, read: (r: Labelled) => Promise<Shown[]>): Promise<Row[]> {
  const rows: Row[] = [];
  const queue = [...requests];
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let r = queue.shift(); r; r = queue.shift()) {
      try { rows.push({ id: r.id, hinglish: !!r.hinglish, ...scoreOne(r, await read(r)) }); }
      catch (e) { rows.push({ id: r.id, hinglish: !!r.hinglish, counts: null, mistakes: [`Failed: ${e instanceof Error ? e.message : e}`] }); }
      console.log(`${name}: ${rows.length} of ${requests.length}`);
    }
  }));
  return rows.sort((a, b) => a.id.localeCompare(b.id));
}

const [a, b] = await Promise.all([runAll("BriefReady", ours), runAll("Plain prompt", (r) => plain(r.message))]);
const total = (rows: Row[]) => rows.reduce((sum, r) => (r.counts ? add(sum, r.counts) : sum), zero());
const table = (heading: string, x: Row[], y: Row[]) => [
  `\n## ${heading}\n`, "| Measure | Target | BriefReady | Plain prompt |", "| --- | --- | --- | --- |",
  ...ROWS.map(([name, target, show]) => `| ${name} | ${target} | ${show(total(x))} | ${show(total(y))} |`),
  `| Requests that failed | 0 | ${x.filter((r) => !r.counts).length} of ${x.length} | ${y.filter((r) => !r.counts).length} of ${y.length} |`,
];
const report = [
  `# Results: ${set} set`, "", `${requests.length} requests, model ${model}, run ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC.`,
  "Failed requests are left out of the other rows. A small set cannot prove an error rate.",
  ...table("All requests", a, b),
  ...(a.some((r) => r.hinglish) ? table("Hinglish only", a.filter((r) => r.hinglish), b.filter((r) => r.hinglish)) : []),
  "\n## BriefReady mistakes\n", ...a.filter((r) => r.mistakes.length).flatMap((r) => [`- ${r.id}`, ...r.mistakes.map((m) => `  - ${m}`)]),
].join("\n");
writeFileSync(path.join("eval", `results-${set}.md`), report + "\n");
console.log(`\n${report}\n\nSaved to eval/results-${set}.md`);
