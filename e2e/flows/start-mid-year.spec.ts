import type { Page } from "@playwright/test";
import { APP_URL } from "../environment";
import { expect, test } from "../fixtures";

// #330: a company that starts in the middle of the year. The months before it started aren't late returns on
// Afatet, and they are sealed together with one reason. On a phone, as the admin of a company of its own.
test.use({ viewport: { width: 390, height: 844 } });

const [year, month] = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Belgrade", dateStyle: "short" }).format(new Date()).split("-");
const fits = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

test("the months before the company started are not late, and are sealed in one go", async ({ page, context, kontix }) => {
  test.skip(Number(month) < 3, "a company needs two months before its first one");
  const before = Number(month) - 1;
  await kontix.signUp("E2E Start Mid Year");
  await kontix.createCompany({ name: "E2E Mesi i vitit SH.P.K.", nui: "811000330", vatRegistered: true });
  await context.addCookies([{ name: "kontix-business-period", value: `${year}-${month}`, url: APP_URL }]);

  await page.goto("/deadlines");
  await expect(page.getByRole("heading", { name: "Afatet", level: 1 })).toBeVisible();
  await expect(page.getByText("Deklarimi i TVSH-së")).toHaveCount(13 - Number(month));
  await expect(page.getByText(/Me vonesë/)).toHaveCount(0);

  await page.goto("/month");
  await expect(page.getByText(`Muaj të mëparshëm ende të hapur: ${before}. Muajt vulosen me radhë.`)).toBeVisible();
  await page.getByRole("button", { name: `Vulos ${before} muajt para fillimit`, exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Vulosi muajt", exact: true }).click();
  await expect(dialog).toContainText("Shkruani arsyen e vulosjes.");
  await fits(page);
  await dialog.getByLabel("Arsyeja").fill("Kompania filloi më vonë");
  await dialog.getByRole("button", { name: "Vulosi muajt", exact: true }).click();

  await expect(page.getByText("Muajt e mëparshëm janë të vulosur")).toBeVisible();
  await expect(page.getByRole("button", { name: /para fillimit/ })).toHaveCount(0);
  await fits(page);

  // The first of them carries the reason, and the company's own month is still open.
  await context.addCookies([{ name: "kontix-business-period", value: `${year}-01`, url: APP_URL }]);
  await page.goto("/month");
  await expect(page.getByRole("region", { name: "Muaji është vulosur" })).toContainText("Arsyeja: Kompania filloi më vonë");
});
