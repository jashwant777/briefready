# BriefReady

Turns an unclear client message into a brief both sides can agree on. Built by team Dracarys for CodeOfDuty, Round 2 (started 29 December 2026).

**Live app:** https://briefready-rho-lake.vercel.app

Paste a message. Each point is labelled **Confirmed**, **Unclear** or **Missing**, with the client's own words beside it. You get an editable brief, a checklist and ranked questions.

**The AI proposes, code decides, a person approves.**

## Run it

Needs Node.js 20.9 or later.

```
npm install
copy .env.example .env.local
npm run dev
```

Put an Adaption API key in `.env.local`. Groq works too: set `BRIEFREADY_PROVIDER=groq` and add a Groq key. Without one the app runs in rules-only mode and says so on screen.

With both keys, Groq is only a backup. Setting `BRIEFREADY_SECOND_READER=on` sends every message to both services. Where they differ on one of the five key decisions, the point becomes Unclear and a person decides. It is off by default. The free Groq plan allows 100 requests a day, so the last 5 are kept for outages.

| Command | What it does |
| --- | --- |
| `npm test` | Tests the quote checks, wording rules, score, gate and API route |
| `npm run eval practice` | Measures error rates on labelled requests. Uses AI credit. See `eval/README.md` |
| `npm run typecheck` | Checks types |
| `npm run build`, then `npm run e2e` | Tests the full workflow in a browser. Uses no AI credit |

## Where things are

| File | Job |
| --- | --- |
| `src/lib/ai.ts` | Sends one request to Adaption, retries once, then tries Groq if it has a key. Checks the reply's shape, and asks once more if it is wrong |
| `src/lib/templates.ts` | 13 project types and the extra questions each one adds, two at most |
| `src/lib/draft.ts` | Checks the draft saved in the browser before using it |
| `src/lib/extract.ts` | Asks the AI for proposals. The AI never sets a score or a final label |
| `src/lib/suggest.ts` | Asks the AI for answers the client could pick, in the background once the message has been read |
| `src/lib/options.ts` | Checks each suggested answer, holds the fixed ones, and works out budget options |
| `src/lib/replies.ts` | Splits a whole numbered reply, such as "1b, 2a", into one answer for each question |
| `src/lib/quote.ts` | Finds each quote in the client's message. No match means the proposal is rejected |
| `src/lib/rules.ts` | Finds tentative words, exclusions, vague words, dates and amounts |
| `src/lib/support.ts` | Checks that a date or a content owner quote answers the question, not only that the words are real |
| `src/lib/stated.ts` | Finds things said outright, such as "the deadline is flexible", "I don't know the budget" or "I need a website in 7 days" |
| `src/lib/label.ts` | Decides each label, and handles replies and hand edits |
| `src/lib/compare.ts` | Compares two AI readings when the second reader is on. It can only turn a settled point into a question |
| `src/lib/score.ts` | Brief Readiness score and gate |
| `src/lib/brief.ts` | Questions, brief text and checklist |
| `src/app/` | Screens and the two API routes |

## How it works

```
client message
  -> AI (one call): suggests points, each with a quote          extract.ts, ai.ts
  -> code: finds each quote in the message, or rejects it        quote.ts
  -> code: applies wording rules and sets the label              rules.ts, label.ts
  -> code: calculates the score and finds what is missing        score.ts, brief.ts
  -> AI (second call): suggests answers to the open questions    suggest.ts
  -> code: drops prices, dates, vague and refused answers        options.ts
  -> person: edits, asks the client, approves each reply         Home.tsx
```

| Decision | Why |
| --- | --- |
| The AI's quote is only a search key. The words on screen are cut from the client's message | An invented quote cannot be displayed |
| Labels and the score come from fixed rules | The same labels always give the same score. The AI runs at temperature 0, but its reading of a message can still vary between runs |
| A picked option is recorded as "chosen from options we suggested" | It is our wording, so it is never shown as the client's words |
| The AI may suggest time but never a price. Budget options are the freelancer's day rate times the working days | The AI does not know anyone's prices |
| One AI call to read, and one to suggest answers, with no tools and no chain of steps | It is cheaper, faster and easier to check |
| A deadline or content owner is Confirmed only if the AI and the word rules agree. One exception: if the AI found the deadline but was unsure, plain words such as "I need a website in 7 days" settle it | A real quote can still be about something else, such as the day of an event. If the AI says a date is for an event or part of the work, a person decides |
| "Flexible" and "I don't know" in the first message are read by code | The AI sometimes left them out, so the client was asked again |
| A reply that seems to change an agreed budget or deadline shows a warning | The brief should not stay out of date without anyone noticing |
| Two budgets that disagree are both shown, and the client is asked which is right | Picking one would be a guess |
| "3 weeks before" is worked out from the event date by code, and still needs a person to agree | The AI can get dates wrong, and so can we |
| A reply waits for approval and shows before and after | Nothing agreed changes silently |
| If the AI fails, word rules take over and the screen says so | The user can still finish by hand |
| Drafts stay in the browser, with no database yet | Nothing needs an account. Drafts cannot be shared between devices |

## Known limits

- A matching quote does not prove the reading is right. A person still has to check it.
- The vague-word list is short. It has a few Hinglish words and will miss other spellings.
- Error rates have not been measured yet. The AI has only been tried on about 100 practice messages written by AI, which do not count as results. Suggested answers were tried on only a few of them.
- Event dates, dates for part of the work and content owners are checked by the AI and by short word lists. Unusual wording can still get past both, or cause a question that was not needed.
- English works best. Dates with Tamil and Hindi month names are read, but most word rules are English with some Hinglish. Suggested answers are always in English.
- A second budget is found by short word lists, so unusual wording can hide it.
- A message can be up to 8,000 characters. A longer one is not cut: the page asks you to shorten it.
- The warning about a changed budget or deadline uses short word lists. It covers only those two, misses most Hinglish wording, and cannot compare a date with a period such as "3 weeks".
- Amounts written in words, such as "twenty thousand", are left Unclear.
- A quote longer than 20 words must match the message word for word, apart from case, spacing and punctuation.
- "No", "not" and "without" are read by word rules, which can misread long sentences.
- Project type is guessed from words in the message. The user can change it, but the message is not read again.
- The extra questions for each project type come from published client questionnaires and our judgement. They have not been checked with freelancers. The Round 1 plan had one specialised type; there are now twelve.
- Suggested answers can steer a client, so there are three at most and the client can always use their own words.
- Suggested times are rough AI estimates, and they change between runs. In two runs on the same made-up shop message, the largest system went from "5 to 6 months" to "10 to 12 weeks". We have not checked them against finished projects. Published times for similar work differ widely.
- Options are made again when the deliverable or project type changes, which uses another AI call.
- Undo history is lost when the page is reloaded.
- A whole reply can be split only if the client kept the question numbers. A reply in free text is pasted against one question; if it also mentions a date or an amount, the app points that out but does not record it.
- Not built yet: agreed open items, a link for the client to answer on, and publishing a brief. The Round 1 plan puts the first two in Round 3.
- The Round 1 plan ruled out price estimates. Budget options are only the freelancer's own rate multiplied by suggested days, and appear only if they enter a rate.
- "Flexible" and "I don't know" are found by short English word lists in the first message. Unusual wording is still left to the AI or asked again.
- An answer about a vague word counts only if it names an example, a colour, a layout or a number. Other clear answers may stay Unclear until a person rewords them.
- A finish check that is an opinion, such as "when I am happy", is Unclear. The word list for this is short.
- Two amounts or two dates in one answer are left Unclear, even when a person could add them up.
- The request limit is kept in memory for each server, so it slows casual abuse only.

## Disclosure

- **AI tools:** Claude Code (Anthropic) wrote most of this code so far, its tests and this file, directed by the team. AI also helped research and draft the Round 1 plan.
- **AI in the product:** DeepSeek V4.1 Flash, hosted by Adaption. Groq is the backup and is used only if a Groq key is set. The Round 1 plan named Claude Haiku; we changed to a service with free credits.
- **Libraries:** Next.js, React, Zod, chrono-node, Vitest, Playwright, axe-core, tsx.
- **Templates or earlier code:** none.
- **Saved example:** the bakery message, its replies, its saved reading and its options were written for the demo. They are not from a real client.
