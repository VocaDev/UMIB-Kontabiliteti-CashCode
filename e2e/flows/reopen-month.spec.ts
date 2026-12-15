import type { Page } from "@playwright/test";
import { APP_URL } from "../environment";
import { expect, test } from "../fixtures";

// #352: a sealed month is reopened with a reason, takes an entry and is sealed again. On a phone, as the
// admin of a company of its own, so no other flow's month is touched. January, the first month to seal.
test.use({ viewport: { width: 390, height: 844 } });

async function giveReason(page: Page, button: string, confirm: string, reason: string) {
  await page.getByRole("button", { name: button, exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Arsyeja").fill(reason);
  await dialog.getByRole("button", { name: confirm, exact: true }).click();
}

test("a sealed month is reopened with a reason, takes an entry and is sealed again", async ({ page, context, kontix }) => {
  await kontix.signUp("E2E Reopen Month");
  await kontix.createCompany({ name: "E2E Rihapja SH.P.K.", nui: "811000352", vatRegistered: false });
  const year = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Belgrade", year: "numeric" }).format(new Date());
  await context.addCookies([{ name: "kontix-business-period", value: `${year}-01`, url: APP_URL }]);

  await page.goto("/month");
  await giveReason(page, "Vulos muajin", "Vulose muajin", "Muaji pa lëvizje");
  const sealed = page.getByRole("region", { name: "Muaji është vulosur" });
  await expect(sealed).toContainText("Arsyeja: Muaji pa lëvizje");

  // Without a reason the dialog asks for one and the month stays sealed.
  await page.getByRole("button", { name: "Rihap muajin", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Rihape muajin", exact: true }).click();
  await expect(dialog).toContainText("Shkruani arsyen e rihapjes.");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await dialog.getByLabel("Arsyeja").fill("Mungon një shitje");
  await dialog.getByRole("button", { name: "Rihape muajin", exact: true }).click();
  await expect(page.getByRole("button", { name: "Vulos muajin", exact: true })).toBeVisible();
  await expect(sealed).toHaveCount(0);

  // The month takes an entry again.
  await page.goto("/journal/new");
  await page.getByLabel("Data", { exact: true }).fill(`15.01.${year}`);
  await page.getByLabel("Data", { exact: true }).press("Tab");
  await page.getByLabel("Përshkrimi", { exact: true }).fill("E2E #352 shitje");
  await page.getByLabel("Rreshti 1: Llogaria").selectOption({ label: "2650 Arka" });
  await page.getByLabel("Debi", { exact: true }).first().fill("1000,00");
  await page.getByLabel("Debi", { exact: true }).first().press("Tab");
  await page.getByLabel("Rreshti 2: Llogaria").selectOption({ label: "7010 Shitja e produkteve" });
  await page.getByLabel("Kredi", { exact: true }).nth(1).fill("1000,00");
  await page.getByLabel("Kredi", { exact: true }).nth(1).press("Tab");
  await page.getByRole("button", { name: "Posto regjistrimin" }).click();
  await expect(page).toHaveURL(/\/journal$/);
  await expect(page.getByText("E2E #352 shitje")).toBeVisible();

  // Its round amount is a warning with a link, and the month seals again all the same.
  await page.goto("/month");
  await expect(page.getByText("Regjistrime me shuma të rrumbullakëta: 1")).toBeVisible();
  await expect(page.getByRole("link", { name: /RK-\d{4}-0001 \(1[\s\u00a0]000,00 €\)/ })).toHaveAttribute("href", /^\/journal#entry-/);
  await giveReason(page, "Vulos muajin", "Vulose muajin", "Me shitjen e re");
  await expect(sealed).toContainText("Arsyeja: Me shitjen e re");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
