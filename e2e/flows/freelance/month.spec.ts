// A12–A13 (#236): a freelancer closes the month of client A. The missing NUI is added on TVSH dhe librat, the
// books are the same as in A's own-business view, the return is filed, the month is sealed on Periudhat and
// its report sent. A then refuses an entry for that month, and client B's months stay open.
import type { Page } from "@playwright/test";
import { APP_URL } from "../../environment";
import { expect, test } from "../../fixtures";

async function addClient(page: Page, name: string, nui: string) {
  await page.goto("/clients");
  await page.getByRole("link", { name: "Klient i ri" }).click();
  await page.getByLabel("Emri i biznesit").fill(name);
  await page.getByLabel("NUI", { exact: true }).fill(nui);
  await page.getByLabel("Lloji i biznesit").selectOption("services");
  await page.getByLabel("A jeni të regjistruar për TVSH?").selectOption({ label: "Po" });
  await page.getByRole("button", { name: "Krijo klientin" }).click();
  await expect(page.getByRole("heading", { name: `${name}: hapat` })).toBeVisible();
  return (await page.context().cookies()).find((cookie) => cookie.name === "kontix-client")!.value;
}

const setCookie = (page: Page, name: string, value: string) => page.context().addCookies([{ name, value, url: APP_URL }]);

/** The page fits a 390 px phone, and the mode switch sits below it instead of over its buttons (A30). */
async function expectPhone(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await expect(page.locator(".shell-mode-switch")).toHaveCSS("position", "static");
}

test("A12–A13 · the accountant fixes the NUI, files the VAT, seals the month and sends its report", async ({ page, kontix }) => {
  test.slow(); // a whole month, two clients
  const [year, thisMonth] = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Belgrade" }).format(new Date()).split("-");
  test.skip(thisMonth === "01", "VAT is declared after the month ends, and a new company has no earlier month");
  await page.setViewportSize({ width: 390, height: 844 });
  const dialog = page.getByRole("dialog");

  await kontix.signUp("E2E Kontabilisti", "accountant");
  const clientB = await addClient(page, "Klienti B SH.P.K.", "811000237");
  const clientA = await addClient(page, "Klienti A SH.P.K.", "811000236");
  await setCookie(page, "kontix-business-period", `${year}-01`);

  // A purchase of 118.00 with VAT, from a supplier with no NUI.
  await page.goto("/expenses/new");
  await page.getByLabel("Çka bleve?").selectOption({ index: 1 });
  await page.getByRole("button", { name: "+ Furnitor i ri" }).click();
  await page.getByLabel("Emri i furnitorit").fill("Furnitori pa NUI");
  await page.getByRole("button", { name: "Shto furnitorin" }).click();
  await expect(page.getByLabel("Emri i furnitorit")).toHaveCount(0);
  await page.getByLabel("Sa kushtoi?").fill("118,00");
  await page.getByLabel("Sa kushtoi?").press("Tab");
  await page.getByText("Po, 18%", { exact: true }).click();
  await page.getByLabel("Data", { exact: true }).fill(`20.01.${year}`);
  await page.getByLabel("Data", { exact: true }).press("Tab");
  await page.getByText("Para në dorë", { exact: true }).click();
  await page.getByRole("button", { name: "Regjistro", exact: true }).click();
  await expect(page.getByText(/^U regjistrua: /)).toBeVisible();

  // Periudhat says that the VAT is missing, and its link opens TVSH dhe librat.
  await page.goto("/periods");
  await expect(page.getByText("Librat e vërteta të Klienti A SH.P.K.")).toBeVisible();
  const seal = page.getByRole("button", { name: "Vulos muajin", exact: true });
  await expect(seal).toBeDisabled();
  await expectPhone(page);
  await page.getByRole("listitem").filter({ hasText: "TVSH-ja e muajit nuk është deklaruar ende." }).getByRole("link", { name: "Rregullo" }).click();
  await expect(page).toHaveURL(/\/vat$/);

  // The return waits for the NUI. Nine digits save it to the supplier, and the check clears on the same page.
  await expect(page.getByText(/^Furnitori pa NUI nuk ka NUI/)).toBeVisible();
  await expect(page.getByRole("button", { name: "I shkarkova", exact: true })).toHaveCount(0);
  await expectPhone(page);
  const nui = page.getByLabel("NUI e furnitorit Furnitori pa NUI");
  await nui.fill("12345");
  await page.getByRole("button", { name: "Shto NUI" }).click();
  await expect(nui).toHaveAttribute("aria-invalid", "true");
  await nui.fill("810000236");
  await page.getByRole("button", { name: "Shto NUI" }).click();
  await expect(nui).toHaveCount(0);
  await expect(page.getByRole("button", { name: "I shkarkova", exact: true })).toBeVisible();

  // A's books are the same rows as A's own-business export.
  const books = () => Promise.all(["sales", "purchases"].map(async (book) => {
    const response = await page.request.get(`/api/export/vat-books?book=${book}&period=${year}-01`);
    expect(response.ok()).toBe(true);
    return response.text();
  }));
  const asAccountant = await books();
  expect(asAccountant[1]).toContain("810000236");
  await setCookie(page, "kontix-mode", "business");
  await setCookie(page, "kontix-business-company", clientA);
  expect(await books()).toEqual(asAccountant);
  await setCookie(page, "kontix-mode", "firm");

  // The other steps, then the checklist is complete.
  await page.getByRole("button", { name: "I shkarkova", exact: true }).click();
  await page.getByRole("button", { name: "E dorëzova në EDI", exact: true }).click();
  await page.getByLabel("Numri i konfirmimit nga EDI").fill("EDI-A12-01");
  await page.getByRole("button", { name: "Ruaj", exact: true }).click();
  await expect(page.getByText(/Numri i EDI: EDI-A12-01\./)).toBeVisible();
  await page.goto("/periods");
  await seal.click();
  await dialog.getByLabel("Arsyeja").fill("TVSH-ja u dorëzua");
  await dialog.getByRole("button", { name: "Vulose muajin", exact: true }).click();
  await expect(page.getByRole("region", { name: /^Vulosja, janar/ })).toContainText("Arsyeja: TVSH-ja u dorëzua");

  // The report goes once, with the note.
  const report = page.getByRole("region", { name: "Raporti për klientin" });
  await report.getByRole("button", { name: "Dërgo raportin klientit" }).click();
  await dialog.getByLabel("Shënimi për klientin (opsional)").fill("Janari u mbyll pa vërejtje.");
  await expectPhone(page);
  await dialog.getByRole("button", { name: "Dërgo raportin", exact: true }).click();
  await expect(report).toContainText("Janari u mbyll pa vërejtje.");
  await expect(report.getByRole("button", { name: "Dërgo raportin klientit" })).toHaveCount(0);

  // A refuses a later entry for the sealed month.
  await page.goto("/journal/new");
  await page.getByLabel("Data", { exact: true }).fill(`25.01.${year}`);
  await page.getByLabel("Data", { exact: true }).press("Tab");
  await expect(page.getByText("Muaji janar është mbyllur. Zgjidhni një datë në një muaj të hapur.")).toBeVisible();

  // B's months are all still open.
  await setCookie(page, "kontix-client", clientB);
  await page.goto("/periods");
  await expect(page.getByText("Librat e vërteta të Klienti B SH.P.K.")).toBeVisible();
  const months = page.getByRole("region", { name: `Periudhat e ${year}` });
  await expect(months.getByText("E hapur", { exact: true })).toHaveCount(12);
  await expect(months.getByText("E vulosur", { exact: true })).toHaveCount(0);
});
