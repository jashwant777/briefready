import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// Automatic checks catch only some problems. They do not replace testing by hand.
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
for (const width of [1280, 375]) {
  test(`no automatic WCAG failures at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    const check = async (where: string) => {
      const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
      expect(violations.map((v) => `${where}: ${v.id} ${v.nodes.map((n) => n.target).join(" | ")}`)).toEqual([]);
    };
    await page.goto("/");
    await page.getByRole("button", { name: "Try the bakery example" }).waitFor();
    await check("paste");
    await page.getByRole("button", { name: "Try the bakery example" }).click();
    await page.getByText("How this score is made").click();
    await page.getByRole("button", { name: /Budget “cheap”/ }).click();
    await check("points");
    await page.getByRole("button", { name: "Start over" }).click();
    await check("start over");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: `test-results/start-over-${width}.png` });
    await page.getByRole("button", { name: "Keep it" }).click();
    await page.getByRole("button", { name: /^Questions/ }).click();
    await page.getByRole("button", { name: "Open to quotes" }).click();
    await check("questions");
    if (width === 1280) await page.screenshot({ path: "test-results/questions2.png" });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    for (const tab of ["Brief", "Checklist"]) { await page.getByRole("button", { name: tab, exact: true }).click(); await check(tab); }
  });
}
