import { APP_URL } from "../environment";
import { expect, test } from "../fixtures";

// #392: the quarter of a small individual business without VAT (form IS). 1 000.00 for services in the first quarter:
// 9% is 90.00, and the owner's pension is 30% of the minimum wage, because a third of the tax is less.
test("small business · the quarter is computed, declared once and paid", async ({ page, context, kontix }) => {
  test.slow();
  const [year, month] = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Belgrade" }).format(new Date()).split("-");
  test.skip(Number(month) < 4, "a quarter is declared after it ends, and a new company has no earlier year");
  await kontix.signUp("E2E Tremujori");
  await kontix.createCompany({ name: "E2E Berberi", nui: "811000394", vatRegistered: false });
  await context.addCookies([{ name: "kontix-business-period", value: `${year}-01`, url: APP_URL }]);

  // Until the owner says so in Cilësimet, there are only the books.
  await page.goto("/month");
  await expect(page.getByRole("heading", { name: `Librat e tremujorit 1, ${year}` })).toBeVisible();
  await expect(page.getByRole("heading", { name: /formulari IS/ })).toHaveCount(0);
  await page.goto("/settings");
  await page.getByLabel("Forma e biznesit").selectOption("individual");
  await page.getByLabel("Si paguan tatimin në fitim?").selectOption("small");
  await page.locator("section").filter({ has: page.getByRole("heading", { name: "Të dhënat e kompanisë" }) }).getByRole("button", { name: "Ruaj", exact: true }).click();
  await expect(page.getByText("U ruajt.")).toBeVisible();

  await page.goto("/sales/manual");
  await page.getByLabel("Prej nga erdhën?").selectOption({ label: "Shërbime" });
  await page.getByLabel("Sa para hynë?").fill("1000,00");
  await page.getByLabel("Sa para hynë?").press("Tab");
  await page.getByText("Në bankë", { exact: true }).click();
  await page.getByLabel("Data", { exact: true }).fill(`20.01.${year}`); // the form starts with today
  await page.getByLabel("Data", { exact: true }).press("Tab");
  await page.getByRole("button", { name: "Regjistro", exact: true }).click();
  await expect(page.getByText(/U regjistrua: Shërbime/)).toBeVisible();

  await page.goto("/month");
  const section = page.getByRole("region", { name: `Tremujori 1 i vitit ${year} (formulari IS)` });
  await expect(section.getByLabel(/^Nga shërbimet/)).toHaveValue("services");
  await expect(section.getByRole("status")).toContainText("90,00 €");
  await section.getByRole("button", { name: "Regjistro si të deklaruar" }).click();
  await expect(section.getByText("Deklaruar", { exact: true })).toBeVisible();
  await expect(section.getByRole("button", { name: "Regjistro si të deklaruar" })).toHaveCount(0);

  for (const query of ["book=sales", "book=purchases", "book=sales&format=xlsx", "book=purchases&format=xlsx"]) {
    const book = await page.request.get(`${APP_URL}/api/export/vat-books?${query}&period=${year}-01`);
    expect(book.status(), query).toBe(200);
    if (query === "book=sales") expect(await book.text()).toContain("1000.00");
  }

  await page.goto("/expenses");
  const tax = page.locator("#pagat").getByRole("listitem").filter({ hasText: "Tatimi i tremujorit deri në" });
  await tax.getByRole("button", { name: "Paguaj", exact: true }).click();
  await tax.getByRole("button", { name: "Nga banka" }).click();
  await expect(tax).toHaveCount(0);
});
