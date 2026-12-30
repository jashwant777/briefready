import { expect, test, type Page } from "@playwright/test";

const START = "What did the client ask for?";
const errors = (page: Page) => { const all: string[] = []; page.on("pageerror", (e) => all.push(e.message)); page.on("console", (m) => { if (m.type() === "error") all.push(m.text()); }); return all; };
/** Holds back the page's scripts until it is called, like a slow phone connection. */
async function holdScripts(page: Page) {
  let release = () => {};
  const open = new Promise<void>((r) => { release = r; });
  await page.route("**/_next/static/**/*.js", async (r) => { await open; await r.continue(); });
  return release;
}

test("the first HTML holds the page, its title and its link preview", async ({ request }) => {
  const html = await (await request.get("/")).text();
  const seen = html.replace(/<script[\s\S]*?<\/script>/g, "");
  for (const words of ["<h1>BriefReady</h1>", START, "Evidence Chain", "Decision Debt", "Client Room", "Your draft is kept only in this browser"]) expect(seen).toContain(words);
  expect(html).toContain("<title>BriefReady: turn an unclear client message into a clear brief</title>");
  expect(html).toContain('property="og:title"');
  expect(html).toContain('rel="canonical" href="https://briefready-rho-lake.vercel.app"');
  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toContain("Allow: /");
  expect(robots).toContain("Sitemap: https://briefready-rho-lake.vercel.app/sitemap.xml");
  expect(await (await request.get("/sitemap.xml")).text()).toContain("<loc>https://briefready-rho-lake.vercel.app</loc>");
});
test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("the start page can be read", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: START })).toBeVisible();
    // Text search skips noscript, so it is found by its tag.
    await expect(page.locator("noscript p")).toBeVisible();
    await expect(page.locator("noscript p")).toContainText("Reading a message needs JavaScript.");
  });
});
test("words typed before the page is ready are kept", async ({ page }) => {
  const bad = errors(page);
  const release = await holdScripts(page);
  await page.goto("/", { waitUntil: "commit" });
  await page.getByLabel("Client’s message").pressSequentially("Website for my shop");
  await expect(page.getByRole("button", { name: "Try the bakery example" })).toBeDisabled();
  release();
  await expect(page.getByRole("button", { name: "Check this message" })).toBeEnabled();
  await expect(page.getByLabel("Client’s message")).toHaveValue("Website for my shop");
  await page.reload();
  await expect(page.getByLabel("Client’s message")).toHaveValue("Website for my shop");
  expect(bad).toEqual([]);
});
test("saved work opens without the start page showing first", async ({ page }) => {
  const bad = errors(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Try the bakery example" }).click();
  await expect(page.getByText("35%", { exact: true })).toBeVisible();
  const release = await holdScripts(page);
  await page.reload({ waitUntil: "commit" });
  await expect(page.getByRole("heading", { name: START, includeHidden: true })).toBeAttached();
  await expect(page.getByRole("heading", { name: START, includeHidden: true })).toBeHidden();
  release();
  await expect(page.getByText("35%", { exact: true })).toBeVisible();
  await expect(page.locator("html[data-draft]")).toHaveCount(0);
  await page.getByRole("button", { name: "Start over" }).click();
  await page.getByRole("button", { name: "Yes, clear it" }).click();
  await expect(page.getByRole("heading", { name: START })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: START })).toBeVisible();
  expect(bad).toEqual([]);
});
test("a damaged draft does not hide the page", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("briefready-draft-v1", '{"text":5,"draft":{"broken":true}}'));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: START })).toBeVisible();
  await page.getByRole("button", { name: "Try the bakery example" }).click();
  await expect(page.getByText("35%", { exact: true })).toBeVisible();
});
