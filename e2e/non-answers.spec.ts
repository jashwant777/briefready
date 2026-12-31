import { expect, test } from "@playwright/test";

test("a reply that says nothing is not agreed, and a real one is", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Try the bakery example" }).click();
  await page.getByRole("button", { name: /^Questions/ }).click();
  const done = page.locator("ol.questions > li").filter({ has: page.locator("b", { hasText: "Definition of done" }) }).first();
  await done.getByLabel("Client’s answer").fill("will tell later");
  await done.getByRole("button", { name: "Review answer" }).click();
  await expect(done.getByText("This does not answer the question. Ask again.")).toBeVisible();
  await done.getByRole("button", { name: "Reject" }).click();
  await done.getByLabel("Client’s answer").fill("All 5 pages load on a phone");
  await done.getByRole("button", { name: "Review answer" }).click();
  await expect(done.getByText("Stated in the client’s reply.")).toBeVisible();
});
