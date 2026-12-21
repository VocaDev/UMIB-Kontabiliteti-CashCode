import { expect, test } from "../fixtures";

test("rail hover preserves row position, keyboard holds flyout, and language refreshes headings", async ({ page, kontix }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await kontix.signIn("companyAdmin");
  await page.goto("/business-summary");
  await page.getByRole("button", { name: "Palos menynë" }).click();
  await page.mouse.move(700, 90);
  const branch = page.locator(".shell-branch").filter({ has: page.locator('a[href="/month"]') });
  const before = await branch.boundingBox();
  await branch.hover();
  const flyout = page.locator("#shell-sub-month");
  await expect(flyout).toBeVisible();
  expect((await branch.boundingBox())!.y).toBe(before!.y);
  const panel = await flyout.boundingBox();
  const main = await page.locator(".shell-main").boundingBox();
  expect(panel!.x + panel!.width).toBeLessThanOrEqual(main!.x + 1);
  await page.mouse.move(900, 80);
  const button = page.getByRole("button", { name: "Nënmenyja: Muaji" });
  await button.focus();
  await button.press("Enter");
  await expect(flyout).toBeVisible();
  const language = page.getByRole("button", { name: "Ndrysho gjuhën (SQ)" });
  await language.focus();
  await expect(language).toBeFocused();
  await expect(flyout).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(flyout).toBeHidden();
  await page.getByRole("button", { name: "Ndrysho gjuhën (SQ)" }).click();
  await expect(page.getByRole("heading", { name: "Summary", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Përmbledhja", exact: true })).toHaveCount(0);
});

