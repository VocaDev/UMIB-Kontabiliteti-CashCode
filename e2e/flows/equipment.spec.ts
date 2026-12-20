// Pajisjet (#216): register an asset, post the month's depreciation, reverse it, correct the cost and post again.
import { expect, test } from "../fixtures";

test("a reversed depreciation opens the month and the asset again", async ({ page, kontix }) => {
  await kontix.signUp("E2E Pajisjet");
  await expect(page).toHaveURL(/\/kompania-e-re$/);
  await kontix.createCompany({ name: "E2E Pajisjet SH.P.K.", nui: "811000216", vatRegistered: false });
  await expect(page.getByRole("heading", { name: "Përmbledhja" })).toBeVisible();

  await page.goto("/equipment");
  const dialog = page.getByRole("dialog");
  const setCost = async (amount: string) => {
    const cost = dialog.getByLabel("Kostoja pa TVSH");
    await cost.fill(amount);
    await cost.press("Tab");
  };
  // Bought last December, so every month of this year takes its share: 1 200.00 over 5 years is 20.00.
  await page.getByRole("button", { name: "Shto pajisje" }).click();
  await dialog.getByLabel("Emri").fill("Mikser industrial");
  await dialog.getByLabel("Data e blerjes").fill(`${new Date().getFullYear() - 1}-12-10`);
  await setCost("1200,00");
  await expect(dialog.getByText(/20,00 € çdo muaj për 60 muaj/)).toBeVisible();
  await dialog.getByRole("button", { name: "Ruaj" }).click();
  await expect(dialog).toBeHidden();

  const post = page.getByRole("button", { name: /^Regjistro amortizimin/ });
  const postMonth = async (total: string) => {
    await post.click();
    await expect(dialog.getByText(new RegExp(`amortizim gjithsej ${total} €`))).toBeVisible();
    await dialog.getByRole("button", { name: "Regjistro", exact: true }).click();
    await expect(page.getByText(/Amortizimi i .+ u regjistrua në libra\./)).toBeVisible();
    await expect(post).toHaveCount(0);
  };
  await postMonth("20,00");

  // Posted: the cost is locked.
  const edit = page.getByRole("button", { name: "Ndrysho Mikser industrial" });
  await edit.click();
  await setCost("1500,00");
  await dialog.getByRole("button", { name: "Ruaj" }).click();
  await expect(dialog.getByRole("alert")).toContainText("ndryshon vetëm emri");
  await dialog.getByRole("button", { name: "Anulo" }).click();

  // Storno from Regjistrimet.
  await page.goto("/journal");
  await page.getByRole("listitem").filter({ hasText: "Amortizimi ·" }).getByRole("button", { name: "Storno", exact: true }).click();
  await dialog.getByLabel("Arsyeja").fill("E2E #216");
  await dialog.getByRole("button", { name: "Stornoje" }).click();
  await expect(dialog).toBeHidden();

  // The month is open again: correct the cost, then post 25.00.
  await page.goto("/equipment");
  await expect(post).toBeVisible();
  await edit.click();
  await setCost("1500,00");
  await dialog.getByRole("button", { name: "Ruaj" }).click();
  await expect(dialog).toBeHidden();
  await postMonth("25,00");
});
