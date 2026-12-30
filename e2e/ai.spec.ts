import { expect, test } from "@playwright/test";

// Its own address, so these tests and the ones in other files do not share one limit of 10 messages a minute.
test.use({ baseURL: "http://localhost:3112", permissions: ["clipboard-read", "clipboard-write"], extraHTTPHeaders: { "x-forwarded-for": "10.0.0.2" } });
const CAFE = "Hi, need a nice website for my new cafe. It should look modern and have our menu on it, no blog. Can you do it this week?";

test("paste, AI reading, reply, approve, edit and copy", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#privacy")).toContainText("hosted by Adaption");
  await page.getByLabel("Client’s message").fill(CAFE);
  await page.getByRole("button", { name: "Check this message" }).click();

  await expect(page.getByText("1 AI suggestion was rejected")).toBeVisible();
  await expect(page.getByText("table booking")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Confirmed Not wanted “no blog”/ })).toBeVisible();
  await expect(page.getByText("30%", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: /^Questions/ }).click();
  await expect(page.getByText("You wrote “nice” and “modern”.")).toBeVisible();
  await page.getByRole("button", { name: "Copy 4 key questions" }).click();
  await expect(page.getByText("Copied.")).toBeVisible();
  expect((await page.evaluate(() => navigator.clipboard.readText())).split("\n").filter((l) => /^\d\./.test(l))).toHaveLength(4);

  const ask = (kind: string) => page.locator("ol.questions > li").filter({ has: page.locator("b", { hasText: kind }) }).first();
  await ask("Definition of done").getByLabel("Client’s answer").fill("what do you mean?");
  await ask("Definition of done").getByRole("button", { name: "Review answer" }).click();
  await expect(page.getByText("This does not answer the question.")).toBeVisible();
  await page.getByRole("button", { name: "Reject" }).click();
  await expect(ask("Definition of done").getByLabel("Client’s answer")).toBeFocused();
  await ask("Budget").getByLabel("Client’s answer").fill("₹20,000 and I need it by 20 January 2030");
  await ask("Budget").getByRole("button", { name: "Review answer" }).click();
  await expect(page.getByText("This reply also seems to answer: deadline.")).toBeVisible();
  await expect(page.getByText("30%", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByText("50%", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Brief", exact: true }).click();
  await page.locator("#brief").fill("My own wording");
  await page.getByRole("button", { name: "Checklist", exact: true }).click();
  await page.reload();
  await page.getByRole("button", { name: "Brief", exact: true }).click();
  await expect(page.locator("#brief")).toHaveValue("My own wording");
  await page.getByRole("button", { name: "Copy brief" }).click();
  await expect(page.getByText("Copied.")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("My own wording");
});

test("one answer settles every style word, and changed points offer old edits back", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Client’s message").fill(CAFE);
  await page.getByRole("button", { name: "Check this message" }).click();
  await page.getByRole("button", { name: "Brief", exact: true }).click();
  await page.locator("#brief").fill("My own wording");
  await page.getByRole("button", { name: "Questions (7)" }).click();
  const look = page.locator("ol.questions > li").filter({ hasText: "“nice” and “modern”" });
  await look.getByLabel("Client’s answer").fill("Like the Blue Tokai site");
  await look.getByRole("button", { name: "Review answer" }).click();
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByRole("button", { name: "Questions (6)" })).toBeVisible();
  await page.getByRole("button", { name: "Brief", exact: true }).click();
  await expect(page.locator("#brief")).toHaveValue(/Blue Tokai/);
  await page.getByRole("button", { name: "Bring back my wording" }).click();
  await expect(page.locator("#brief")).toHaveValue("My own wording");
});

test("when the AI fails, the screen says only word rules were used", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Client’s message").fill("BREAK. Website for my shop, budget 20k");
  await page.getByRole("button", { name: "Check this message" }).click();
  await expect(page.getByText(/AI extraction is unavailable, so only the word rules were used/)).toBeVisible();
});

test("changing the project type swaps its questions and not the score", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Try the bakery example" }).click();
  await page.getByLabel("Project type").selectOption({ label: "Video editing" });
  await expect(page.getByRole("button", { name: /Video length/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Domain and hosting/ })).toHaveCount(0);
  await expect(page.getByText("35%", { exact: true })).toBeVisible();
});

test("a damaged saved draft keeps the message and does not break the page", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Client’s message").waitFor();
  await page.evaluate(() => localStorage.setItem("briefready-draft-v1", JSON.stringify({ text: "Website for my shop", draft: { message: "x" } })));
  await page.reload();
  await expect(page.getByLabel("Client’s message")).toHaveValue("Website for my shop");
});

test("a reply that changes something agreed is pointed out, and changes nothing by itself", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Client’s message").fill(CAFE);
  await page.getByRole("button", { name: "Check this message" }).click();
  await page.getByRole("button", { name: /^Questions/ }).click();
  const ask = (kind: string) => page.locator("ol.questions > li").filter({ has: page.locator("b", { hasText: kind }) }).first();
  await ask("Budget").getByLabel("Client’s answer").fill("30k");
  await ask("Budget").getByRole("button", { name: "Review answer" }).click();
  await page.getByRole("button", { name: "Approve" }).click();
  await ask("Content owner").getByLabel("Client’s answer").fill("I will send the photos. Also my budget is now only 15k");
  await ask("Content owner").getByRole("button", { name: "Review answer" }).click();
  await expect(page.getByText("This may change something already agreed.")).toBeVisible();
  await expect(page.getByText("but this reply says “Also my budget is now only 15k”")).toBeVisible();
  await page.getByRole("button", { name: "Approve" }).click();
  await page.getByRole("button", { name: "Brief", exact: true }).click();
  await expect(page.locator("#brief")).toHaveValue(/Budget: “30k”/);
});
test("a long paste is never cut without saying so", async ({ page }) => {
  await page.goto("/");
  const box = page.getByLabel("Client’s message");
  await box.focus();
  await page.evaluate(() => navigator.clipboard.writeText("a word ".repeat(1300) + "budget is 30k"));
  await page.keyboard.press("ControlOrMeta+V");
  await expect(box).toHaveValue(/budget is 30k$/);
  await expect(page.getByText("Nothing was cut.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Check this message" })).toBeDisabled();
  await box.fill(CAFE);
  await expect(page.getByRole("button", { name: "Check this message" })).toBeEnabled();
});
