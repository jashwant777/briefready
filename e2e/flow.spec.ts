import { expect, test } from "@playwright/test";

test("bakery: 35%, reject changes nothing, then 90%", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Try the bakery example" }).click();
  await expect(page.getByText("35%", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /Deadline “quickly”/ }).click();
  await expect(page.locator("blockquote mark.on")).toHaveText("quickly");
  await page.screenshot({ path: "test-results/points.png", fullPage: true });

  await page.getByRole("button", { name: /^Questions/ }).click();
  const answer = async (kind: string, text: string, verdict: "Approve" | "Reject") => {
    const item = page.locator("ol.questions > li").filter({ has: page.locator("b", { hasText: kind }) }).first();
    await item.getByLabel("Client’s answer").fill(text);
    await item.getByRole("button", { name: "Review answer" }).click();
    if (verdict === "Reject") await page.screenshot({ path: "test-results/questions.png", fullPage: true });
    await item.getByRole("button", { name: verdict }).click();
  };
  await answer("Deadline", "In 3 weeks", "Reject");
  await expect(page.getByText("35%", { exact: true })).toBeVisible();
  await answer("Deadline", "In 3 weeks", "Approve");
  await answer("Budget", "₹10–25k", "Approve");
  await answer("Definition of done", "I don't know", "Approve");
  await answer("Content owner", "I'll provide it", "Approve");
  await expect(page.getByText("90%", { exact: true })).toBeVisible();
  await expect(page.getByText("Ready to quote")).toBeVisible();

  await page.reload();
  await expect(page.getByText("90%", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Brief", exact: true }).click();
  await expect(page.locator("#brief")).toHaveValue(/Budget: “₹10–25k” \(our reading: ₹10,000 to ₹25,000\)/);
  await page.screenshot({ path: "test-results/brief.png", fullPage: true });
});

test("answered example: budget moves 90, 80, 90", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "See it answered" }).click();
  await expect(page.getByText("90%", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /Budget/ }).first().click();
  await page.getByRole("button", { name: "I don’t know", exact: true }).click();
  await expect(page.getByText("80%", { exact: true })).toBeVisible();
  await expect(page.getByText("Advice requested")).toBeVisible();
  await page.getByRole("button", { name: "Open to quotes", exact: true }).click();
  await expect(page.getByText("Ready to quote")).toBeVisible();
});

test("a pasted message works without the AI, on a phone, by keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  await page.goto("/");
  await page.getByLabel("Client’s message").fill("Website chahiye jaldi, budget 20k. <b>maybe a blog later</b>");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page.getByText(/AI extraction is unavailable/)).toBeVisible();
  await expect(page.locator("blockquote")).toContainText("<b>maybe a blog later</b>");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await page.screenshot({ path: "test-results/phone.png", fullPage: true });
});

test("quick answers need approval, can be undone, and are not shown as the client's words", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Try the bakery example" }).click();
  await page.getByRole("button", { name: /^Questions/ }).click();
  await page.getByRole("button", { name: "The client provides the text, photos and logo", exact: true }).click();
  await expect(page.getByText("35%", { exact: true })).toBeVisible();
  await expect(page.locator(".diff ins")).toHaveText("The client provides the text, photos and logo (chosen from options we suggested)");
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByText("50%", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Undo last change" }).click();
  await expect(page.getByText("35%", { exact: true })).toBeVisible();
});

test("starting over asks on the page, and clears only after a yes", async ({ page }) => {
  const popups: string[] = [];
  page.on("dialog", (d) => { popups.push(d.type()); void d.dismiss(); });
  await page.goto("/");
  await page.getByRole("button", { name: "Try the bakery example" }).click();
  const start = page.getByRole("button", { name: "Start over" });
  const score = page.getByText("35%", { exact: true });
  await start.focus();
  // Pressing Enter twice must not lose the work.
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Keep it" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(start).toBeFocused();
  await expect(score).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("group", { name: "Clear this brief from this browser?" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(start).toBeFocused();
  await expect(score).toBeVisible();

  await start.click();
  await page.getByRole("button", { name: "Yes, clear it" }).click();
  const box = page.getByLabel("Client’s message");
  await expect(box).toHaveValue("");
  await page.reload();
  await expect(box).toHaveValue("");
  // A second message works straight away.
  await box.fill("Need a logo for my cafe. Budget is 5k.");
  await page.getByRole("button", { name: "Check this message" }).click();
  await expect(start).toBeVisible();
  await expect(page.locator("blockquote")).toContainText("Need a logo for my cafe.");
  expect(popups).toEqual([]);
});

test("a later answer to an “I don’t know” question goes to that question", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "See it answered" }).click();
  await page.getByRole("button", { name: /^Questions/ }).click();
  const items = page.locator("ol.questions > li");
  const done = items.filter({ has: page.locator("b", { hasText: "Definition of done" }) });
  const last = await items.count();
  await expect(done).toHaveJSProperty("value", last);
  await page.getByText("Client Room: paste the client’s whole reply").click();
  await page.getByLabel(/^Reply with question numbers/).fill(`1. Large photos and a dark colour scheme, like the Theobroma website\n${last}. When a customer can place an order on a phone`);
  await page.getByRole("button", { name: "Sort into questions" }).click();
  await expect(page.getByText("2 answers were found.")).toBeVisible();
  await expect(items.first().locator(".diff ins")).not.toContainText("When a customer");
  await expect(done.locator(".diff ins")).toContainText("When a customer can place an order on a phone");
  await expect(page.getByText("90%", { exact: true })).toBeVisible();
  await done.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByText("100%", { exact: true })).toBeVisible();
});
