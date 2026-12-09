import { expect, test } from "../fixtures";

test("a new business posts opening balances and sees the available cash", async ({ page, kontix }) => {
  await kontix.signUp("E2E Business Creator");
  await expect(page).toHaveURL(/\/kompania-e-re$/);

  const name = "E2E Test SH.P.K.";
  await kontix.createCompany({ name, nui: "811000001", vatRegistered: true });
  await expect(page.getByRole("heading", { name: "Përmbledhja" })).toBeVisible();
  await page.getByRole("link", { name: "Vendos gjendjen fillestare" }).click();

  for (const [label, amount] of [["Para në bankë", "5000,00"], ["Para në arkë (kesh)", "500,00"]]) {
    const input = page.getByRole("textbox", { name: label, exact: true });
    await input.fill(amount);
    await input.press("Tab");
  }
  await page.getByRole("button", { name: "Regjistro gjendjen fillestare" }).click();
  await expect(page.getByText(/Gjendja fillestare është regjistruar \(RK-\d{4}-0001,/)).toBeVisible();

  await page.goto("/business-summary");
  await expect(page.getByRole("heading", { name: "Përmbledhja" })).toBeVisible();
  await expect(page.getByText(/E2E Test SH\.P\.K\.,/)).toBeVisible();
  const cashTile = page.getByText("Para në bankë dhe arkë", { exact: true }).locator("..");
  await expect(cashTile).toContainText(/5[\s\u00a0\u202f]500,00/);
});
