import { expect, test, type Page } from "@playwright/test";

const refuse = async (page: Page) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Try the bakery example" }).click();
  await page.getByRole("button", { name: /^Questions/ }).click();
  const budget = page.locator("ol.questions > li").filter({ has: page.locator("b", { hasText: "Budget" }) }).first();
  await budget.getByLabel("Client’s answer").fill("I can't pay 20k");
  await budget.getByRole("button", { name: "Review answer" }).click();
  await expect(budget.getByText("The client is turning this amount down, not agreeing to it.")).toBeVisible();
  return budget;
};

test("approving a refused amount does not raise the score", async ({ page }) => {
  const budget = await refuse(page);
  await budget.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByRole("button", { name: "Undo last change" })).toBeEnabled();
  await expect(page.getByText("35%", { exact: true })).toBeVisible();
});

test("after a refused amount is rejected, the real one is agreed", async ({ page }) => {
  const budget = await refuse(page);
  await budget.getByRole("button", { name: "Reject" }).click();
  await budget.getByLabel("Client’s answer").fill("15k is fine");
  await budget.getByRole("button", { name: "Review answer" }).click();
  await budget.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByText("50%", { exact: true })).toBeVisible();
});
