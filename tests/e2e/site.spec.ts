import { expect, test } from "@playwright/test";
import { expectSound } from "./helpers";

for (const path of ["/", "/employers", "/privacy", "/sign-in", "/talk", "/no-such-page"]) {
  test(`${path} is accessible and fits the screen`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator("h1")).toHaveCount(1);
    await expectSound(page);
  });
}

test("the site says it is in test mode and links lead somewhere", async ({ page, request }) => {
  await page.goto("/");
  await expect(page.getByText("Test mode on this computer")).toBeVisible();
  const links = await page.locator("a[href^='/']").evaluateAll((all) => all.map((a) => a.getAttribute("href")!));
  for (const link of new Set(links)) expect((await request.get(link)).status(), link).toBe(200);
});

test("shows an offline page and recovers", async ({ page, context }) => {
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  await page.goto("/employers");
  await expect(page.getByRole("heading", { name: "You’re offline" })).toBeVisible();
  await context.setOffline(false);
  await page.getByRole("link", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Five people");
});

test("works in a right-to-left layout", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => { document.documentElement.dir = "rtl"; });
  await expectSound(page);
});
