import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/suggest/route";
import { briefText, NAMES, questionsText, toClient } from "@/lib/brief";
import { readDraft } from "@/lib/draft";
import { BAKERY_MESSAGE, BAKERY_OPTIONS } from "@/lib/example";
import { addByHand, buildPoints, mark, proposeAnswer } from "@/lib/label";
import { checkChoices, commonChoices, letterChoice, MAX_CHOICES, periodOf, pick, pricedChoices } from "@/lib/options";
import { missing, TEMPLATE_KEYS, TEMPLATES } from "@/lib/templates";
import type { Kind } from "@/lib/types";

const now = new Date("2026-12-29T14:00:00+05:30");
const MESSAGE = "Customers complain frequently and I feel like we're losing money somewhere. No mobile app please.";
const check = (kind: Kind, texts: string[], refused: string[] = []) => checkChoices(kind, texts.map((text) => ({ text, quote: "" })), MESSAGE, refused, now).map((c) => c.text);

it("every fixed option settles its question under the normal rules", () => {
  for (const t of TEMPLATE_KEYS) for (const kind of ["deliverable", "deadline", "definitionOfDone", "contentOwner", "style", ...TEMPLATES[t].extras] as Kind[]) {
    const list = commonChoices(kind, t);
    expect(list.length, `${t} ${kind}`).toBeLessThanOrEqual(MAX_CHOICES);
    if (!(t === "general" && kind === "deliverable")) expect(list.length, `${t} ${kind}`).toBeGreaterThan(1);
    for (const { text } of list) expect(addByHand(missing(kind), text, now).status, `${t} ${kind}: ${text}`).toBe("confirmed");
  }
});
it("the saved example passes the same checks as an AI reply", () => {
  for (const [kind, list] of Object.entries(BAKERY_OPTIONS))
    expect(checkChoices(kind as Kind, list.map((c) => ({ text: c.text, quote: c.because ?? "" })), BAKERY_MESSAGE, [], now)).toEqual(list);
});
it.each<[string, Kind, string]>([
  ["a price", "deliverable", "A ₹50,000 billing system"], ["a price in words we read", "deliverable", "Billing system for 50k"],
  ["a calendar date", "deadline", "20 January 2027"], ["a time that is not a period", "deadline", "As soon as possible"], ["an endless period", "deadline", "30 months: everything"],
  ["a vague look", "style", "A modern look"], ["a tentative answer", "deliverable", "Maybe a billing system"], ["a question", "definitionOfDone", "Does it work?"],
  ["a non-answer", "deliverable", "Not sure"], ["one letter", "deliverable", "b"], ["an essay", "deliverable", "billing ".repeat(30)],
])("drops %s", (_, kind, text) => expect(check(kind, [text])).toEqual([]));
it("drops anything the client refused, repeats, and a fourth option", () => {
  expect(check("deliverable", ["A mobile app for staff", "A billing system"], ["No mobile app please"])).toEqual(["A billing system"]);
  expect(check("deliverable", ["Billing system", "billing system.", "Stock system", "Order system", "Staff system"])).toEqual(["Billing system", "Stock system", "Order system"]);
});
it.each<[string, Kind, string]>([
  ["unclear voices", "adspend", "We pay Google directly; your fee is separate"], ["unclear voices", "definitionOfDone", "You approve the final cut after two review rounds"],
])("drops %s seen in a real AI reply (%s)", (_, kind, text) => expect(check(kind, [text])).toEqual([]));
it.each<[Kind, string]>([
  ["definitionOfDone", "The clinic appears in the local map listing for five searches"], ["definitionOfDone", "Ads account shows bookings from at least ten new patients"], ["definitionOfDone", "Clinic ranks in local search"],
  ["style", "Two examples sent: warm colour grade, calm camera moves"], ["style", "Share two dhaba logos with warm colors"], ["usage", "All above plus editable source files for later changes"],
])("drops a weak option seen in a real AI reply (%s: %s)", (kind, text) => expect(check(kind, [text])).toEqual([]));
it("keeps finish checks the freelancer controls", () => {
  const good = ["The freelancer shows a report where clinic calls are counted", "Reminders appear on two test Android phones at the set time", "A customer can place a test order on a phone"];
  expect(check("definitionOfDone", good)).toEqual(good);
  expect(check("definitionOfDone", ["Client approves the colour on a shared link"])).toEqual(["The client approves the colour on a shared link"]);
});
it("takes a leading yes off an option", () => expect(check("feature", ["Yes: local SEO first, then ads"])).toEqual(["Local SEO first, then ads"]));
it("does not show a reason that explains nothing", () => {
  const reasons = (kind: Kind, asked = "") => checkChoices(kind, ["Billing system", "Stock system"].map((text) => ({ text, quote: "losing money" })), MESSAGE, [], now, asked).map((c) => c.because);
  expect(reasons("deliverable")).toEqual(["losing money", null]);
  expect(reasons("users")).toEqual([null, null]);
  expect(reasons("deliverable", "we're losing money somewhere")).toEqual([null, null]);
});
it("reads a spending limit as a budget hint, not as something refused", () => {
  const m = "I have a budget, but I don't want to spend unnecessarily. I don't want a blog.";
  const { points } = buildPoints(m, [{ kind: "budget", proposedLabel: "unclear", quote: "I have a budget, but I don't want to spend unnecessarily", reading: "" }, { kind: "feature", proposedLabel: "confirmed", quote: "a blog", reading: "" }], "software", now);
  expect(points.find((p) => p.kind === "budget")).toMatchObject({ status: "unclear", why: "No amount or range is stated." });
  expect(points.filter((p) => p.kind === "exclusion").map((p) => p.evidence!.text)).toEqual(["a blog"]);
});
it("shows a reason only when it is in the message, word for word", () => {
  const reason = (quote: string) => checkChoices("deliverable", [{ text: "A billing system", quote }], MESSAGE, [], now)[0]!.because;
  expect(reason("losing money somewhere")).toBe("losing money somewhere");
  expect(reason("we lost stock last month")).toBeNull();
  expect(reason("losing monney somewhere")).toBeNull();
});
it("works out a budget from the freelancer's own rate", () => {
  expect(periodOf("4 to 6 weeks: billing")).toMatchObject({ low: 20, high: 30, covers: "billing" });
  const [a, b] = pricedChoices([{ text: "4 to 6 weeks: billing only", because: null }, { text: "10 days", because: null }], "2,000");
  expect(a!.text).toBe("₹40,000 to ₹60,000 for 4 to 6 weeks: billing only");
  expect(b!.text).toBe("₹20,000 for 10 days");
  expect(pick(missing("budget"), a!.text, now)).toMatchObject({ status: "confirmed", reading: "₹40,000 to ₹60,000" });
  expect(pricedChoices([{ text: "2 weeks", because: null }], "$100")[0]!.text).toBe("$1,000 for 2 weeks");
  for (const rate of ["", "soon", "5"]) expect(pricedChoices([{ text: "2 weeks", because: null }], rate)).toEqual([]);
});
it("never shows a picked option as the client's words, and forgets the pick when the answer changes", () => {
  const picked = pick(missing("deliverable"), "A billing and stock system", now);
  expect(picked).toMatchObject({ status: "confirmed", evidence: null, picked: true });
  const brief = briefText("", [picked]);
  expect(brief).toContain("A billing and stock system (chosen from options we suggested)");
  expect(brief).not.toContain("“A billing");
  expect(addByHand(picked, "A till", now).picked).toBeUndefined();
  expect(proposeAnswer(picked, "I want a till", now)!.picked).toBeUndefined();
  expect(mark(picked, "dontknow").picked).toBeUndefined();
});
it("reads a letter only as an option that was sent", () => {
  const sent = ["one", "two"];
  for (const r of ["b", "B)", "(b)", "2b", "2. b", "option B", "b please", "B is fine, thanks"]) expect(letterChoice(r, sent), r).toBe("two");
  for (const r of ["c", "d", "bb", "b and more", "b but with a logo", ""]) expect(letterChoice(r, sent), r).toBeNull();
  expect(letterChoice("b", undefined)).toBeNull();
  for (const r of ["b", "b but with a logo", "a but cheaper"]) expect(proposeAnswer(missing("deliverable"), r, now)!.status, r).toBe("unclear");
  expect(proposeAnswer(missing("deliverable"), "a website for my shop", now)!.status).toBe("confirmed");
});
it("puts lettered options under each copied question", () => {
  const text = questionsText([missing("deadline"), missing("budget")], "all", "software", { deadline: ["3 weeks", "6 weeks"] });
  expect(text).toContain("Reply with a letter or in your own words.");
  expect(text).toContain("flexible?\n   a) 3 weeks\n   b) 6 weeks\n2. ");
  expect(questionsText([missing("deadline")], "all")).not.toContain("letter");
});
it("talks to the client in copied options", () => {
  expect(toClient("The client provides the text")).toBe("You provide the text");
  expect(toClient("The freelancer posts without approval")).toBe("We post without approval");
  expect(toClient("Every agreed item works and the client has approved it")).toBe("Every agreed item works and you have approved it");
  expect(toClient("At the client’s place")).toBe("At your place");
});
it("drops damaged options but keeps the brief", () => {
  const draft = { message: "m", title: "", rejected: 0, notice: null, template: "software", ticked: [], points: [missing("deadline")], mode: "ai" };
  const read = (extra: object) => readDraft(JSON.stringify({ text: "m", draft: { ...draft, ...extra } }))!.draft!;
  expect(read({ options: { basis: "x", failed: false, choices: { deadline: "bad" } }, sent: 4, removed: [1], rate: {} })).toEqual(draft);
  const good = { options: { basis: "x", failed: false, choices: { deadline: [{ text: "3 weeks", because: null }] } }, sent: { deadline: ["3 weeks"] }, removed: ["a"], rate: "2000" };
  expect(read(good)).toEqual({ ...draft, ...good });
});

const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); vi.stubEnv("ADAPTION_API_KEY", "x"); vi.stubEnv("GROQ_API_KEY", ""); vi.stubEnv("BRIEFREADY_PROVIDER", "");
  vi.spyOn(console, "info").mockImplementation(() => {}); vi.spyOn(console, "error").mockImplementation(() => {}); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
const body = { message: MESSAGE, template: "software", open: [{ id: "deliverable", kind: "deliverable", words: "" }, { id: "deadline", kind: "deadline", words: "" }], settled: [], refused: ["No mobile app please"] };
const post = (b: object, ip: string, origin?: string) => POST(new Request("http://app.test/api/suggest", { method: "POST", headers: { host: "app.test", "x-forwarded-for": ip, ...(origin && { origin }) }, body: JSON.stringify(b) }));
const says = (questions: object[]) => Response.json({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify({ questions }) } }], usage: null });

it("matches checked options to their questions", async () => {
  fetchMock.mockResolvedValueOnce(says([
    { number: 1, options: [{ text: "A billing system", quote: "losing money" }, { text: "A mobile app", quote: "" }] },
    { number: 2, options: [{ text: "soon", quote: "" }] }, { number: 9, options: [{ text: "Extra", quote: "" }] }]));
  expect(await (await post(body, "a")).json()).toEqual({ choices: { deliverable: [{ text: "A billing system", because: "losing money" }] } });
  expect(JSON.parse(fetchMock.mock.calls[0]![1]!.body as string).messages[1].content).toContain("2. Deadline:");
});
it("asks once more when the AI returns nothing, then says it failed", async () => {
  fetchMock.mockResolvedValueOnce(says([])).mockResolvedValueOnce(says([{ number: 1, options: [{ text: "A billing system", quote: "" }] }]));
  expect((await post(body, "c")).status).toBe(200);
  fetchMock.mockImplementation(async () => says([]));
  expect((await post(body, "c")).status).toBe(503);
  expect(fetchMock).toHaveBeenCalledTimes(4);
});
it("refuses bad requests without calling the AI, and reports a failure plainly", async () => {
  expect((await post(body, "b", "https://evil.example")).status).toBe(403);
  for (const bad of [{}, { ...body, open: [] }, { ...body, open: [{ id: "budget", kind: "budget", words: "" }] }, { ...body, open: [{ id: "c", kind: "constraint", words: "" }] }, { ...body, message: "x".repeat(8001) }]) expect((await post(bad, "b")).status).toBe(400);
  expect(fetchMock).not.toHaveBeenCalled();
  fetchMock.mockResolvedValue(new Response("no", { status: 401 }));
  expect((await post(body, "b")).status).toBe(503);
  for (let i = 0; i < 9; i++) await post(body, "b");
  expect((await post(body, "b")).status).toBe(429);
});
it("names every kind of point", () => expect(new Set(Object.values(NAMES)).size).toBe(Object.keys(NAMES).length));
