import type { Page } from "@playwright/test";
import { APP_URL, kosovoToday } from "../environment";
import { expect, test } from "../fixtures";
import { liveLastYear } from "../worker";

// #238: the owner of a business closes last year on the screens alone, on a phone: the list on Viti leads to
// November, November is sealed, December closes with the year, and afterwards everything is read only. The
// first ten months are sealed by the setup, as they only repeat what month-close.spec.ts does.
test.use({ viewport: { width: 390, height: 844 } });

const fits = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

test("last year is closed from Viti, its statements equal Raportet, and then it is read only", async ({ page, context, kontix }) => {
  test.slow();
  const year = Number(kosovoToday().slice(0, 4)) - 1;
  const nui = "811000738";
  await kontix.signUp("E2E Viti");
  await kontix.createCompany({ name: "E2E Viti SH.P.K.", nui, vatRegistered: false });
  liveLastYear({ companyNui: nui, year });
  await context.addCookies([{ name: "kontix-business-period", value: `${year}-04`, url: APP_URL }]);

  // Viti names November as the first thing missing, and leads to it.
  await page.goto("/year-end");
  const close = page.getByRole("button", { name: "Mbylle vitin", exact: true });
  await expect(close).toBeDisabled();
  await expect(page.getByText("Dhjetori shikohet pasi të vulosen muajt para tij")).toBeVisible();
  await fits(page);
  await page.getByRole("button", { name: "Shko te nëntor", exact: true }).click();
  await expect(page).toHaveURL(/\/month$/);
  await page.getByRole("button", { name: "Vulos muajin", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Arsyeja").fill("Nëntori u kontrollua");
  await dialog.getByRole("button", { name: "Vulose muajin", exact: true }).click();
  await expect(page.getByRole("region", { name: "Muaji është vulosur" })).toContainText("Arsyeja: Nëntori u kontrollua");

  // December offers the close of the year instead of its own seal, and leads to the list.
  await context.addCookies([{ name: "kontix-business-period", value: `${year}-12`, url: APP_URL }]);
  await page.goto("/month");
  await expect(close).toBeEnabled();
  await expect(page.getByRole("button", { name: "Vulos muajin", exact: true })).toHaveCount(0);

  // Before the close: what the business has is the same figure on Raportet and on the balance sheet.
  await page.goto("/business-reports");
  await expect(page.getByRole("listitem").filter({ hasText: "Çka kam" }).first()).toContainText("700,05");
  await page.getByRole("link", { name: "Pasqyrat zyrtare", exact: true }).click();
  await expect(page.getByText(`Viti ${year} është ende i hapur.`)).toBeVisible();
  await expect(page.getByRole("row", { name: /^Pasuritë gjithsej/ })).toContainText("700,05");
  await fits(page);

  await page.goto("/year-end");
  await expect(close).toBeEnabled();
  await close.click();
  await expect(dialog).toContainText("700,05 €, kalon në llogarinë 3400");
  await expect(dialog).toContainText(`viti ${year} nuk rihapet më`);
  await fits(page);
  await dialog.getByRole("button", { name: `Mbylle vitin ${year}`, exact: true }).click();
  const closed = page.getByRole("region", { name: `Viti ${year} është mbyllur` });
  await expect(closed).toContainText("700,05");
  await expect(close).toHaveCount(0);

  // The closing entry is one click away and can't be reversed; December never reopens.
  await closed.getByRole("button", { name: "Hap regjistrimin e mbylljes" }).click();
  await expect(page).toHaveURL(/\/journal#entry-/);
  const entry = page.getByRole("listitem").filter({ hasText: `Mbyllja e vitit ${year}` });
  await expect(entry).toBeVisible();
  await expect(entry.getByRole("button", { name: /Storno/ })).toHaveCount(0);
  await page.goto("/month");
  await expect(page.getByText("Viti është mbyllur, prandaj muajt e tij nuk rihapen më.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Rihap muajin", exact: true })).toHaveCount(0);

  // The five statements after the close, and one PDF for the year however often it is asked for.
  const statements = "/business-reports/official";
  for (const [tab, row, amount] of [["income", "Fitimi (humbja) i vitit", "700,05"], ["cash", "Paraja në fund të vitit", "700,05"],
    ["equity", "Kapitali në fund të vitit", "700,05"], ["balance", "Detyrimet dhe kapitali gjithsej", "700,05"]]) {
    await page.goto(`${statements}?tab=${tab}`);
    await expect(page.getByRole("row", { name: new RegExp(`^${row.replace(/[()]/g, "\\$&")}`) })).toContainText(amount);
    await fits(page);
  }
  await page.goto(`${statements}?tab=notes`);
  await expect(page.getByRole("heading", { name: "Si janë përgatitur pasqyrat" })).toBeVisible();
  await fits(page);
  const requestPdf = async () => {
    await page.goto(statements);
    await page.getByRole("button", { name: "Pasqyrat vjetore (PDF)" }).click();
    await expect(page).toHaveURL(/\?pdf=[\da-f-]{36}$/);
    return new URL(page.url()).searchParams.get("pdf");
  };
  const first = await requestPdf();
  await expect(page.getByRole("status").filter({ hasText: "PDF-ja po përgatitet" })).toBeVisible();
  expect(await requestPdf()).toBe(first);
});
