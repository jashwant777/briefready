# Measuring error rates

| File | What goes in it |
| --- | --- |
| `practice.json` | Three requests written by AI to show the format. **Do not count them in any published result.** |
| `tuning.json` | The team's 24 tuning requests, 5 of them Hinglish. Use these to improve the prompt and rules. |
| `held-back.json` | The team's 16 held-back requests, 3 of them Hinglish. Do not change the prompt or rules after looking at these results. |

Copy the shape of `practice.json`. Rules for labels:

- Copy every `quote` exactly from the message, including spelling mistakes.
- `status` is `confirmed` if the words settle the point, `unclear` if they are vague or tentative, `flexible` if the client says so on purpose.
- `vague` lists words that could mean different things.
- Two people label each request separately, then agree on one version. Write down where they disagreed.
- Use real requests only with permission, and take out names, numbers and addresses.

```
npm run eval tuning -- --check     checks the labels, free
npm run eval tuning                runs the test, uses AI credit
npm run eval held-back             run this once, at the end
npm run eval held-back -- --two    compares one AI with two on the same readings, needs both keys
```

Each run compares BriefReady with a plain prompt on the same model and saves `results-<set>-<model>.md`, including every mistake. Calls are spaced out to stay under the free plan's limit, so 20 requests take about 2 minutes.

A `.json` file beside it logs each request: language, project type, whether the AI or the word rules answered, quotes proposed, verified and rejected, the score, time and mistakes. It does not store the message.

To log the score after the client answers, add `replies` to a request, for example `"replies": { "deadline": "In 3 weeks", "budget": "20k" }`.

To compare models, run the same set again with another name:

```
npm run eval practice -- --model gemma-4-31b-it
npm run eval practice -- --model glm-5.3-flash --reasoning low
```
