export interface Split { answers: { number: number; text: string }[]; /** Words that belong to no question. */ unmatched: string }

const LEAD = "(?:(?:question|answer|ans|q)\\.?[ \\t]*)?[(*_\\[]{0,2}"; // "Ans 1", "Q1", "(1", "*1"
const CLOSE = "[)\\]*_\\uFE0F\\u20E3]{1,3}[.:]?";
/** Three ways to start an answer, from the surest to the least sure. */
const LETTER = new RegExp(`(^|[\\s,;.])${LEAD}(\\d{1,2})(?:(?=[a-c]\\b(?![’'-]))|[ \\t]*[)\\].:*_–-]{0,2}[ \\t]*(?=[a-c](?:[ \\t]*(?:$|[\\n,;.)])|[ \\t]+(?:and[ \\t]+|&[ \\t]*)?[(*]?\\d)))`, "gi"); // "2b", "2) b", "2 - b", but not "2 a day"
const MARKED = new RegExp(`(^|[\\s,;])${LEAD}(\\d{1,2})(?:${CLOSE}|[.:](?!\\d)|[ \\t]*[-–](?=[ \\t]))`, "gi"); // "2.", "2)", "2:", "2 -"
const BARE = /(^|[\n,;])[ \t]*(\d{1,2})[ \t]+(?=\S)/g; // "2 we will check"

const MONTH = /\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s*$/i;
const NOT_AN_ANSWER = /^(?:of\b|am\b|pm\b|and\b|or\b|to\b|x\b|%|(?:(?:more|extra|big|small)\s+)?(?:days?|weeks?|months?|years?|hours?|minutes?|k|lakhs?|lacs?|l|thousand|crores?|products?|photos?|pages?|posts?|people|staff|users?|screens?|words?|rounds?|options?|din|hafte|mahine|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b)/i;

interface Mark { number: number; from: number; to: number; sure: 0 | 1 | 2 }

/** Splits "1b, 2a, 3. we will send photos" by question number. It only sorts: every answer is still reviewed by a person. */
export function splitReply(reply: string, highest: number): Split {
  const read = (re: RegExp, sure: Mark["sure"]) => [...reply.matchAll(re)].map((m): Mark =>
    ({ number: Number(m[2]), from: m.index + m[1]!.length, to: m.index + m[0].length, sure })).filter((m) => m.number >= 1 && m.number <= highest);
  const found = [...read(LETTER, 2), ...read(MARKED, 1), ...read(BARE, 0)].sort((a, b) => a.from - b.from || b.sure - a.sure);
  const marks: Mark[] = [];
  for (const m of found) {
    const last = marks.at(-1);
    if ((last && m.from < last.to) || marks.some((x) => x.number === m.number)) continue;
    const newLine = /(?:^|\n)[ \t]*$/.test(reply.slice(0, m.from));
    if (m.sure < 2) {
      if (m.number <= (last?.number ?? 0) || MONTH.test(reply.slice(0, m.from))) continue; // "January 2."
      // A client may skip a question, as in "1a, 3. next Friday". Without a comma, only the next number in turn counts.
      const afterComma = /[,;][ \t]*$/.test(reply.slice(0, m.from));
      if (!newLine && !(afterComma && m.sure === 1) && m.number !== (last?.number ?? 0) + 1) continue;
    }
    // "2 of us will check" is not question 2, and never when a clearer "2." follows.
    if (m.sure === 0 && (NOT_AN_ANSWER.test(reply.slice(m.to)) || (/^\d/.test(reply.slice(m.to)) && !newLine) || found.some((x) => x.sure > 0 && x.number === m.number))) continue;
    marks.push(m);
  }
  const tidy = (s: string) => s.trim().replace(/^[,;\s]+|(?:[,;\s]+|\s(?:and|&))+$/gi, "").replace(/^([a-c])\.$/i, "$1");
  return {
    answers: marks.map((m, i) => ({ number: m.number, text: tidy(reply.slice(m.to, marks[i + 1]?.from)) })).filter((a) => a.text),
    unmatched: tidy(marks.length ? reply.slice(0, marks[0]!.from) : reply),
  };
}
