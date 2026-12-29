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
