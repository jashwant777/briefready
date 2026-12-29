import { describe, expect, it } from "vitest";
import { numbersFor, questionsText } from "@/lib/brief";
import { proposeAnswer } from "@/lib/label";
import { splitReply } from "@/lib/replies";
import { missing } from "@/lib/templates";
import type { Kind } from "@/lib/types";

const now = new Date("2026-12-29T14:00:00+05:30");
const answer = (kind: Kind, text: string) => { const p = proposeAnswer(missing(kind), text, now)!; return `${p.status}${p.reading ? `: ${p.reading}` : ""}`; };

describe("amounts", () => it.each([
  ["between 20k and 30k", "confirmed: 20,000 to 30,000"], ["between ₹20,000 and ₹30,000", "confirmed: ₹20,000 to ₹30,000"],
  ["₹20,000 now and ₹30,000 later", "unclear"], ["50000 or 60000", "unclear"], ["20k, max 25k", "unclear"],
  ["₹20,000 (20k)", "confirmed: ₹20,000"], ["50k by March 2027", "confirmed: 50,000"], ["10k per month", "confirmed: 10,000 per month"], ["₹500/post", "confirmed: ₹500 per post"],
  ["99 dollars", "confirmed: $99"], ["500 rupees", "confirmed: ₹500"], ["at least 20k", "confirmed: 20,000 or more"], ["not more than 30000", "confirmed: up to 30,000"], ["upto 40k", "confirmed: up to 40,000"], ["can't go above 40k", "confirmed: up to 40,000"],
  ["300 product photos", "unclear"], ["around 1 lakh", "confirmed: 1,00,000"], ["20-30k", "confirmed: 20,000 to 30,000"],
])("%s -> %s", (text, want) => expect(answer("budget", text)).toBe(want)));
describe("dates", () => it.each([
  ["not before March 5", "unclear"], ["after 5 March", "unclear"], ["Feb 15", "confirmed: 15 February 2027"], ["February 15th", "confirmed: 15 February 2027"], ["15/02/2027", "confirmed: 15 February 2027"], ["05/06/2027", "confirmed: 5 June 2027"],
  ["05/06/2027 with marketing 5 pages", "confirmed: 5 June 2027"],
  ["within a month", "confirmed: within a month"], ["a month", "confirmed: a month"], ["before 5 March", "confirmed: 5 March 2027"], ["2 weeks after you start", "confirmed: 2 weeks, counted from another event"], ["15 days after payment", "confirmed: 15 days, counted from another event"],
  ["5 March to 20 March", "confirmed: 5 March 2027 to 20 March 2027"], ["starting 5 March, finish by 20 March", "confirmed: 20 March 2027"], ["in 10 days or by 20 Jan", "unclear"], ["design by 5 Jan, launch by 20 Jan", "unclear"],
  ["2 weeks, so by 12 January", "confirmed: 2 weeks, about 12 January 2027"], ["no later than Feb 15", "confirmed: 15 February 2027"], ["3 posts a month", "unclear"],
])("%s -> %s", (text, want) => expect(answer("deadline", text)).toBe(want)));
it.each(["when I am happy", "when it looks good", "once the client is satisfied", "when we like it", "when it is finished", "when you say it's done", "done"])("does not accept an opinion as a finish check: %s", (t) => expect(answer("definitionOfDone", t)).toBe("unclear"));
it.each(["once all pages open on a phone", "after one round of changes", "when the client approves the final design", "when payment works perfectly", "customer satisfaction survey is added", "once the site is live"])("accepts a finish check that can be tested: %s", (t) => expect(answer("definitionOfDone", t)).toBe("confirmed"));
it("takes no as an answer about sign-in", () => expect(answer("accounts", "no")).toBe("confirmed"));

describe("whole replies", () => {
  const split = (t: string, n = 7) => splitReply(t, n).answers.map((a) => `${a.number}=${a.text}`);
  it.each<[string, string[]]>([
    ["1b, 2a, 3c", ["1=b", "2=a", "3=c"]], ["1b 2a 4c", ["1=b", "2=a", "4=c"]], ["1) b\n2) a", ["1=b", "2=a"]], ["1 b, 2 a", ["1=b", "2=a"]], ["1-b\n2 - a", ["1=b", "2=a"]],
    ["1. 3 weeks\n2. 20k to 30k\n3. We will send photos, and text", ["1=3 weeks", "2=20k to 30k", "3=We will send photos, and text"]],
    ["1b, 2a, 3 we will check, 4a", ["1=b", "2=a", "3=we will check", "4=a"]],
    ["Q1: 1.5 lakh\nQ2: 2 weeks", ["1=1.5 lakh", "2=2 weeks"]],
    ["1. 1.5 lakh, 2 weeks is fine", ["1=1.5 lakh, 2 weeks is fine"]],
    ["1. 20 January 2027\n\n2. ₹10,000", ["1=20 January 2027", "2=₹10,000"]],
    ["1. b\n9. what is this", ["1=b\n9. what is this"]],
    ["1. b 2. a 3. c", ["1=b", "2=a", "3=c"]], ["1b and 2a", ["1=b", "2=a"]], ["(1) b (2) a", ["1=b", "2=a"]], ["*1* b\n*2* a", ["1=b", "2=a"]], ["1️⃣ b\n2️⃣ a", ["1=b", "2=a"]], ["Ans 1: b\nAns 2: a", ["1=b", "2=a"]], ["1b. 2a. 3c.", ["1=b", "2=a", "3=c"]], ["2a, 1b", ["2=a", "1=b"]],
    ["1a, 3. next Friday, 5) we will", ["1=a", "3=next Friday", "5=we will"]], ["1. pages: home, about. 4. b", ["1=pages: home, about.", "4=b"]],
    ["1a\n2 20k\n3 when it is live", ["1=a", "2=20k", "3=when it is live"]],
    ["1. yes, 2 of us will check\n2. b", ["1=yes, 2 of us will check", "2=b"]], ["1. 5 Jan 2027, 2 pm\n2. 40k", ["1=5 Jan 2027, 2 pm", "2=40k"]], ["1. by January 2. Thanks", ["1=by January 2. Thanks"]],
    ["1. We need home, about, 3 products pages, 4 photos\n2. a", ["1=We need home, about, 3 products pages, 4 photos", "2=a"]],
    ["1. about 2 a day\n2. b", ["1=about 2 a day", "2=b"]], ["1. A website, 2. 5 a week", ["1=A website", "2=5 a week"]], ["1b please, 2a but smaller", ["1=b please", "2=a but smaller"]], ["1. for marketing 2. 20k", ["1=for marketing", "2=20k"]],
    ["we need it soon", []], ["3 weeks", []], ["20,000", []], ["", []],
  ])("%j", (text, want) => expect(split(text)).toEqual(want));
  it("shows what it could not place", () => expect(splitReply("Hi, thanks!\n1b\n2a", 5)).toMatchObject({ unmatched: "Hi, thanks!", answers: [{ number: 1 }, { number: 2 }] }));
  it("keeps a question's number after others are answered", () => {
    const all = [missing("deliverable"), missing("deadline"), missing("budget")];
    const first = numbersFor(all, "general");
    expect(first).toEqual({ deliverable: 1, deadline: 2, budget: 3 });
    const left = [...all.slice(1), missing("contentOwner")];
    expect(numbersFor(left, "general", first)).toEqual({ deadline: 2, budget: 3, contentOwner: 4 });
    expect(questionsText(left, "all", "general", {}, numbersFor(left, "general", first))).toContain("\n2. What date");
  });
  it("numbers the smaller questions after the key ones", () => {
    const text = questionsText([missing("deadline"), missing("budget"), missing("pages")], "rest");
    expect(text).toContain("\n3. Which pages");
  });
});
