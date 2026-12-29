# BriefReady

Turns an unclear client message into a brief both sides can agree on. Built by team Dracarys for CodeOfDuty, Round 2 (started 29 December 2026).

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

| Command | What it does |
| --- | --- |
| `npm test` | Tests the quote checks, wording rules, score, gate and API route |
| `npm run eval practice` | Measures error rates on labelled requests. Uses AI credit. See `eval/README.md` |
| `npm run typecheck` | Checks types |
| `npm run build`, then `npm run e2e` | Tests the full workflow in a browser. Uses no AI credit |

## Where things are

| File | Job |
| --- | --- |
| `src/lib/ai.ts` | Sends one request to Adaption, retries once, then tries Groq if it has a key. Checks the reply's shape |
| `src/lib/templates.ts` | Project types and the two extra questions each one adds |
| `src/lib/draft.ts` | Checks the draft saved in the browser before using it |
| `src/lib/extract.ts` | Asks the AI for proposals. The AI never sets a score or a final label |
| `src/lib/quote.ts` | Finds each quote in the client's message. No match means the proposal is rejected |
| `src/lib/rules.ts` | Finds tentative words, exclusions, vague words, dates and amounts |
| `src/lib/label.ts` | Decides each label, and handles replies and hand edits |
| `src/lib/score.ts` | Brief Readiness score and gate |
| `src/lib/brief.ts` | Questions, brief text and checklist |
| `src/app/` | Screens and the one API route |

## Known limits

- A matching quote does not prove the reading is right. A person still has to check it.
- The vague-word list is short. It has a few Hinglish words and will miss other spellings.
- Error rates have not been measured yet. The AI has only been tried on three practice requests written by AI, which do not count as results.
- "No", "not" and "without" are read by word rules, which can misread long sentences.
- Project type is guessed from words in the message. The user can change it, but the message is not read again.
- The extra questions for each project type come from published client questionnaires and our judgement. They have not been checked with freelancers. The Round 1 plan had one specialised type; we added four.
- Undo history is lost when the page is reloaded.
- Each reply is pasted against one question. Splitting one long reply across questions, sharing a link with the client and publishing a brief are not built.
- The request limit is kept in memory for each server, so it slows casual abuse only.

## Disclosure

- **AI tools:** Claude Code (Anthropic) wrote most of the first version of this code, its tests and this file, directed by the team. AI also helped research and draft the Round 1 plan.
- **AI in the product:** DeepSeek V4.1 Flash, hosted by Adaption. Groq is the backup and is used only if a Groq key is set. The Round 1 plan named Claude Haiku; we changed to a service with free credits.
- **Libraries:** Next.js, React, Zod, chrono-node, Vitest, Playwright, axe-core, tsx.
- **Templates or earlier code:** none.
- **Saved example:** the bakery message, its replies and its saved reading were written for the demo. They are not from a real client.
