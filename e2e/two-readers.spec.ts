import { expect, test } from "@playwright/test";

// Port 3113 has stand-ins for both AI services, and the second reader is on.
test.use({ baseURL: "http://localhost:3113", extraHTTPHeaders: { "x-forwarded-for": "10.0.0.9" } });

test("a difference between the two AIs is a question until a person approves it", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#privacy")).toContainText("hosted by Adaption and Groq, to be read");
  await page.getByLabel("Client’s message").fill("Hi, need a nice website for my new cafe. It should look modern and have our menu on it, no blog. Can you do it this week?");
  await page.getByRole("button", { name: "Check this message" }).click();
  const deliverable = page.getByRole("button", { name: /Deliverable/ });
  await expect(deliverable).toContainText("Unclear");
  await deliverable.click();
  await expect(page.getByText("Two AI readings of this differ. Please check the client’s words.")).toBeVisible();
  await page.getByRole("button", { name: "The words support this" }).click();
  await expect(deliverable).toContainText("Confirmed");
  await expect(page.getByText("30%", { exact: true })).toBeVisible();
});
