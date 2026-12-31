import { expect, test } from "@playwright/test";

test("one letter is not sent, and the text stays", async ({ page }) => {
  const calls: string[] = [];
  page.on("request", (r) => { if (r.url().includes("/api/")) calls.push(r.url()); });
  await page.goto("/");
  await page.getByLabel("Client’s message").fill("a");
  await page.getByRole("button", { name: "Check this message" }).click();
  await expect(page.getByText("There are no words to read.")).toBeVisible();
  await expect(page.getByLabel("Client’s message")).toHaveValue("a");
  expect(calls).toEqual([]);
});

test("a hand edit says once who added it, and open style is in the checklist", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Try the bakery example" }).click();
  await page.getByRole("button", { name: "Checklist", exact: true }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Style (Unclear)" })).toBeVisible();

  await page.getByRole("button", { name: "Points", exact: true }).click();
  await page.getByRole("button", { name: /Budget “cheap”/ }).click();
  await page.getByLabel("Write it yourself").fill("20k");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Added by you: 20k")).toBeVisible();
  await expect(page.getByText("Added by you")).toHaveCount(1);
  // The reason a hand edit is still open must stay on screen.
  await page.getByLabel("Write it yourself").fill("cheap");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("No amount or range is stated.")).toBeVisible();
});
