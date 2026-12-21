import type { Page } from "@playwright/test";
import { APP_URL } from "../environment";
import { expect, test } from "../fixtures";

// #384, #385, #387: January has only a purchase, so it ends with 54.00 of VAT credit. February's sale is typed as a
// journal entry with its VAT code: 72.00 of VAT, less the credit, is 18.00 to pay, the same on every screen. Then the
// payment is recorded. On a phone, as the admin of a company of its own.
test.use({ viewport: { width: 390, height: 844 } });

async function declare(page: Page, ediRef: string) {
  await page.goto("/month");
  await page.getByRole("button", { name: "I shkarkova", exact: true }).click();
  await page.getByRole("button", { name: "E dorëzova në EDI", exact: true }).click();
  await page.getByLabel("Numri i konfirmimit nga EDI").fill(ediRef);
  await page.getByRole("button", { name: "Ruaj", exact: true }).click();
  await expect(page.getByText(new RegExp(`Numri i EDI: ${ediRef}\\.`))).toBeVisible();
}

/** The amount beside a label of the VAT sum on Muaji. */
const vatRow = (page: Page, label: string) =>
  page.getByRole("region", { name: /^TVSH-ja për / }).locator("dl > div").filter({ hasText: label });

const expectNoSideScroll = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

test("last month's VAT credit is used first, and VAT typed by hand needs its code", async ({ page, context, kontix }) => {
  test.slow(); // two months
  const [year, month] = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Belgrade" }).format(new Date()).split("-");
  test.skip(Number(month) < 3, "Two months must have ended before both can be declared");
  await kontix.signUp("E2E Kredia");
  await kontix.createCompany({ name: "E2E Kredia SH.P.K.", nui: "811000384", vatRegistered: true });
  const openMonth = (value: string) => context.addCookies([{ name: "kontix-business-period", value: `${year}-${value}`, url: APP_URL }]);

  // January: 354.00 with VAT is 300.00 + 54.00. With VAT the form asks for the supplier; without it, it doesn't.
  await openMonth("01");
  await page.goto("/expenses/new");
  await page.getByLabel("Çka bleve?").selectOption({ index: 1 });
  await page.getByLabel("Sa kushtoi?").fill("354,00");
  await page.getByLabel("Sa kushtoi?").press("Tab");
  await page.getByText("Jo", { exact: true }).click();
  await expect(page.getByLabel("Furnitori (nuk është e detyrueshme)")).toBeVisible();
  await page.getByText("Po, 18%", { exact: true }).click();
  await expect(page.getByText("Me TVSH duhet furnitori")).toBeVisible();
  await page.getByLabel("Data", { exact: true }).fill(`20.01.${year}`);
  await page.getByLabel("Data", { exact: true }).press("Tab");
  await page.getByText("Para në dorë", { exact: true }).click();
  await expect(page.getByRole("button", { name: "Regjistro", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "+ Furnitor i ri" }).click();
  await page.getByLabel("Emri i furnitorit").fill("Furnitori E2E");
  await page.getByLabel("NUI (nuk është e detyrueshme)").fill("810000384");
  await page.getByRole("button", { name: "Shto furnitorin" }).click();
  await expect(page.getByLabel("Emri i furnitorit")).toHaveCount(0);
  await page.getByRole("button", { name: "Regjistro", exact: true }).click();
  await expect(page.getByText(/^U regjistrua: /)).toBeVisible();
  await declare(page, "EDI-KREDI-01");
  await expect(vatRow(page, "Kredi që kalon te muaji tjetër")).toContainText("54,00 €");

  // February: 400.00 + 72.00 in the till. The line on 4720 can't be posted without its VAT code.
  await openMonth("02");
  await page.goto("/journal/new");
  await page.getByLabel("Data", { exact: true }).fill(`10.02.${year}`);
  await page.getByLabel("Data", { exact: true }).press("Tab");
  await page.getByLabel("Përshkrimi", { exact: true }).fill("E2E shitje me TVSH");
  await page.getByRole("button", { name: "Shto një rresht" }).click();
  const entry = [["2650 Arka", "Debi", "472,00"], ["7010 Shitja e produkteve", "Kredi", "400,00"], ["4720 TVSH e pagueshme", "Kredi", "72,00"]] as const;
  for (const [i, [account, side, amount]] of entry.entries()) {
    await page.getByLabel(`Rreshti ${i + 1}: Llogaria`).selectOption({ label: account });
    const field = page.getByLabel(side, { exact: true }).nth(i);
    await field.fill(amount);
    await field.press("Tab");
  }
  const post = page.getByRole("button", { name: "Posto regjistrimin" });
  await expect(post).toBeDisabled();
  await page.getByLabel("Rreshti 3: Kodi i TVSH-së").selectOption({ label: "Shitje 18%" });
  await expect(page.getByLabel("Rreshti 2: TVSH-ja e kësaj shume")).toBeVisible();
  await expectNoSideScroll(page);
  await post.click();
  await expect(page).toHaveURL(/\/journal$/);

  // 72.00 - 54.00 = 18.00, line by line on Muaji and in one sentence on Përmbledhja.
  await page.goto("/month");
  await expect(vatRow(page, "TVSH-ja e këtij muaji")).toContainText("72,00 €");
  await expect(vatRow(page, "Kredi nga muaji i kaluar")).toContainText("54,00 €");
  await expect(vatRow(page, "Për t'u paguar")).toContainText("18,00 €");
  await expectNoSideScroll(page);
  await page.goto("/business-summary");
  await expect(page.getByText(/Deri më 20\.03\.\d{4}: TVSH-ja për shkurt \d{4}, 18,00 €\./)).toBeVisible();
  await expect(page.getByText(/Prej saj u zbrit kredia 54,00 € nga muaji i kaluar\./)).toBeVisible();
  await declare(page, "EDI-KREDI-02");

  // The payment to ATK is filled in: 18.00 from the bank, and it needs no VAT code.
  await page.getByRole("link", { name: "Regjistro pagesën e TVSH-së" }).click();
  await expect(page.getByRole("heading", { name: "Pagesë TVSH-je" })).toBeVisible();
  await expect(page.getByLabel("Debi", { exact: true }).first()).toHaveValue("18,00");
  await post.click();
  await expect(page).toHaveURL(/\/journal$/);
});
