import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

test.use({ baseURL: "http://localhost:3112", permissions: ["clipboard-read", "clipboard-write"] });
const SHOP = "Customers complain frequently, employees make mistakes, and I feel like we're losing money somewhere. I don't know exactly what I need. Can you develop a software solution for my business?";
const ask = (page: Page, kind: string) => page.locator("ol.questions > li").filter({ has: page.locator("b", { hasText: kind }) }).first();
const open = async (page: Page, message: string) => {
  await page.goto("/");
  await page.getByLabel("Client’s message").fill(message);
  await page.getByRole("button", { name: "Check this message" }).click();
  await page.getByRole("button", { name: /^Questions/ }).click();
};

test("software request: options fit, follow the client's choice, and are never quoted as theirs", async ({ page }) => {
  let calls = 0;
  page.on("request", (r) => { if (r.url().endsWith("/api/suggest")) calls++; });
  await open(page, SHOP);
  await expect(page.getByLabel("Project type")).toHaveValue("software");
  await expect(ask(page, "Jobs to handle")).toBeVisible();
  const what = ask(page, "Deliverable");
  await expect(what.locator(".choices li")).toHaveCount(2);
  await expect(what.locator(".choices li").first()).toContainText("Best fit");
  await expect(what.getByText("They wrote “losing money somewhere”")).toBeVisible();
  await expect(page.getByText("words the client never wrote")).toHaveCount(0);
  await expect(ask(page, "Deadline").locator(".choices li")).toHaveText([/8 to 10 weeks/]);
  expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => v.id)).toEqual([]);
  await page.screenshot({ path: "test-results/options.png", fullPage: true });

  await what.getByRole("button", { name: /^A billing and stock system/ }).click();
  await expect(page.locator(".diff ins")).toHaveText("A billing and stock system (chosen from options we suggested)");
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(ask(page, "Deadline").locator(".choices li")).toHaveText([/4 to 6 weeks/, /3 weeks/]);

  await ask(page, "Budget").getByLabel("Your day rate").fill("2000");
  await expect(ask(page, "Budget").getByRole("button", { name: /^₹40,000 to ₹60,000 for 4 to 6 weeks/ })).toBeVisible();
  await ask(page, "Deadline").getByRole("button", { name: /Remove option: 4 to 6/ }).click();
  await expect(ask(page, "Budget").locator(".choices li")).toHaveText([/^₹30,000 for 3 weeks/]);
  await page.getByRole("button", { name: /^Copy 4 key/ }).click();
  await expect(page.getByText("Copied.")).toBeVisible();
  expect((await page.evaluate(() => navigator.clipboard.readText())).replaceAll("\r", "")).toContain("   a) 3 weeks: billing only\n2. ");
  await ask(page, "Deadline").getByLabel("Client’s answer").fill("1a");
  await page.keyboard.press("Enter");
  await expect(page.locator(".diff ins")).toContainText("3 weeks: billing only");
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByRole("button", { name: /^Copy 3 key/ })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: /^Questions/ }).click();
  await expect(ask(page, "Budget").getByLabel("Your day rate")).toHaveValue("2000");
  await page.waitForTimeout(600);
  expect(calls).toBe(2);
});
test("without AI options the common ones appear, and it can try again", async ({ page }) => {
  await open(page, `${SHOP} NOOPTIONS`);
  await expect(page.getByText("AI options are unavailable, so you see common ones.")).toBeVisible();
  await expect(ask(page, "Jobs to handle").getByRole("button", { name: "Billing and stock", exact: true })).toBeVisible();
  await expect(page.getByLabel("Your day rate")).toHaveCount(0);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("Finding options that fit this project…")).toBeVisible();
});
test("a worked-out date and two budgets are settled by the client", async ({ page }) => {
  await open(page, "Our naming ceremony is on 14 March 2031, need invitation cards. They should reach us 10 days before. I can spend 4k, my husband thinks 2k is the max.");
  await expect(ask(page, "Deadline")).toContainText("We make that 4 March 2031. Is that the date you need it by?");
  await expect(ask(page, "Budget")).toContainText("“I can spend 4k” and “my husband thinks 2k is the max”. Which one is right?");
  await ask(page, "Deadline").getByRole("button", { name: "4 March 2031", exact: true }).click();
  await page.getByRole("button", { name: "Approve" }).click();
  await ask(page, "Budget").getByLabel("Client’s answer").fill("4k");
  await page.keyboard.press("Enter");
  await expect(page.locator(".diff ins")).toContainText("4k");
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(ask(page, "Deadline")).toHaveCount(0);
  await expect(ask(page, "Budget")).toHaveCount(0);
});
test("small talk gets no suggested answers", async ({ page }) => {
  let calls = 0;
  page.on("request", (r) => { if (r.url().endsWith("/api/suggest")) calls++; });
  await open(page, "Hi, are you free this week? Wanted to discuss something");
  await expect(page.getByText("No request found yet.")).toBeVisible();
  await expect(ask(page, "Deliverable")).toBeVisible();
  await expect(page.locator(".choices li")).toHaveCount(0);
  await page.waitForTimeout(800);
  expect(calls).toBe(0);
});
test("options are fetched once, before the questions open", async ({ page }) => {
  let calls = 0;
  page.on("request", (r) => { if (r.url().endsWith("/api/suggest")) calls++; });
  await page.goto("/");
  await page.getByLabel("Client’s message").fill(SHOP);
  const ready = page.waitForResponse((r) => r.url().endsWith("/api/suggest"));
  await page.getByRole("button", { name: "Check this message" }).click();
  await ready;
  await expect(page.locator("ol.questions")).toHaveCount(0);
  await page.getByRole("button", { name: /^Questions/ }).click();
  await expect(ask(page, "Deliverable").locator(".choices li").first()).toContainText("Best fit");
  expect(calls).toBe(1);
});
test("options fit a phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await open(page, SHOP);
  await expect(page.getByText("Best fit").first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.screenshot({ path: "test-results/options-phone.png" });
});
test("one pasted reply is sorted into its questions, and each answer needs approval", async ({ page }) => {
  await open(page, SHOP);
  await expect(page.getByText("Best fit").first()).toBeVisible();
  await page.getByRole("button", { name: /^Copy 5 key/ }).click();
  await page.getByRole("button", { name: /^Copy 2 smaller/ }).click();
  expect((await page.evaluate(() => navigator.clipboard.readText()))).toContain("6. Which jobs");
  await page.getByText("Paste the client’s whole reply").click();
  await page.locator("#whole").fill("Thanks!\n1a, 3. between 20k and 30k\n4. when I am happy\n6b");
  await page.getByRole("button", { name: "Sort into questions" }).click();
  await expect(page.getByText(/4 answers were found.*Not matched to a question: “Thanks!”/)).toBeVisible();
  await expect(page.locator(".diff")).toHaveCount(4);
  await expect(page.getByText("6.25%", { exact: true })).toBeVisible();
  await expect(ask(page, "Deliverable").locator("ins")).toContainText("A billing and stock system");
  await expect(ask(page, "Budget").locator("ins")).toContainText("20,000 to 30,000");
  await expect(ask(page, "Definition of done")).toContainText("nobody can check it");
  await expect(ask(page, "Jobs to handle").locator("ins")).toContainText("Customers and orders");
  await expect(ask(page, "Deliverable").getByRole("button", { name: "Approve" })).toBeFocused();
  expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => v.id)).toEqual([]);
  await page.screenshot({ path: "test-results/whole.png", fullPage: true });
  await page.keyboard.press("Enter");
  await expect(ask(page, "Deliverable")).toHaveCount(0);
  await expect(page.locator("ol.questions > li").first()).toHaveJSProperty("value", 2);
  await expect(ask(page, "Budget").getByRole("button", { name: "Approve" })).toBeVisible();
  await expect(page.locator(".diff")).toHaveCount(3);
});
