import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => { await page.goto("/"); await page.getByLabel("Client’s message").waitFor(); });

test("a slow reading can be cancelled without losing the message", async ({ page }) => {
  await page.route("**/api/decode", () => {});
  await page.getByLabel("Client’s message").fill("Website for my shop");
  await page.getByRole("button", { name: "Check this message" }).click();
  await expect(page.getByText("Reading usually takes a few seconds.")).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByText("Stopped. Your text is still here.")).toBeVisible();
  await expect(page.getByLabel("Client’s message")).toHaveValue("Website for my shop");
  await expect(page.getByRole("button", { name: "Check this message" })).toBeEnabled();
});
test("a broken server reply gives a plain message", async ({ page }) => {
  await page.route("**/api/decode", (r) => r.fulfill({ status: 502, contentType: "text/html", body: "<html>bad gateway</html>" }));
  await page.getByLabel("Client’s message").fill("Website for my shop");
  await page.getByRole("button", { name: "Check this message" }).click();
  await expect(page.getByText("The server had a problem. Your text is safe. Please try again.")).toBeVisible();
});
test("keyboard focus follows the work", async ({ page }) => {
  await page.getByRole("button", { name: "Try the bakery example" }).press("Enter");
  await expect(page.getByRole("heading", { name: "Points" })).toBeFocused();
  await page.getByRole("button", { name: "Next: settle 4 key decisions" }).press("Enter");
  await expect(page.getByRole("heading", { name: "Questions (7)" })).toBeFocused();
  const first = page.locator("ol.questions > li").first();
  await first.getByLabel("Client’s answer").fill("In 3 weeks");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Approve" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(first).toContainText("Budget");
  await expect(first.getByLabel("Client’s answer")).toBeFocused();
  await page.keyboard.type("20k");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Reject" }).press("Enter");
  await expect(first.getByLabel("Client’s answer")).toBeFocused();
  await expect(first.getByLabel("Client’s answer")).toHaveValue("20k");
});
