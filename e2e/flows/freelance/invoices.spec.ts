import type { Page } from "@playwright/test";
import { APP_URL } from "../../environment";
import { expect, test } from "../../fixtures";

async function addClient(page: Page, name: string, nui: string) {
  await page.goto("/clients/new");
  await page.getByLabel("Emri i biznesit").fill(name);
  await page.getByLabel("NUI", { exact: true }).fill(nui);
  await page.getByLabel("Lloji i biznesit").selectOption("services");
  await page.getByLabel("A jeni të regjistruar për TVSH?").selectOption({ label: "Po" });
  await page.getByRole("button", { name: "Krijo klientin" }).click();
  await expect(page.getByRole("heading", { name: name + ": hapat" })).toBeVisible();
  return (await page.context().cookies()).find((cookie) => cookie.name === "kontix-client")!.value;
}

test("A10 · the accountant creates, collects and isolates a client's invoice", async ({ page, context, kontix }) => {
  test.slow();
  await kontix.signUp("E2E A10", "accountant");
  const clientB = await addClient(page, "A10 B SH.P.K.", "811000240");
  const clientA = await addClient(page, "A10 A SH.P.K.", "811000241");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/partners");
  await page.getByLabel("Emri", { exact: true }).fill("A10 Klient");
  await page.getByLabel("NUI (opsional)").fill("811000306");
  await page.getByRole("button", { name: "Ruaj partnerin" }).click();
  await expect(page.getByText("Partneri u ruajt.")).toBeVisible();
  await page.getByLabel("Emri", { exact: true }).fill("A10 Dublikatë");
  await page.getByLabel("NUI (opsional)").fill("811000306");
  await page.getByRole("button", { name: "Ruaj partnerin" }).click();
  await expect(page.getByRole("region", { name: "Shto partner" }).getByRole("alert")).toContainText("Ky NUI përdoret tashmë");
  await page.goto("/invoices");
  await page.getByRole("link", { name: "Faturë e re" }).click();
  await page.getByLabel("Klienti").selectOption({ label: "A10 Klient" });
  await page.getByLabel("Çka shite?").selectOption({ index: 1 });
  await page.getByLabel("Përshkrimi").fill("A10 Web");
  await page.getByLabel("Çmimi pa TVSH").fill("100");
  await page.getByLabel("Çmimi pa TVSH").press("Tab");
  await page.getByRole("button", { name: "Lësho", exact: true }).click();
  const issued = page.getByText(/U lëshua fatura SH-\d{4}-0001/);
  await expect(issued).toBeVisible();
  const number = (await issued.textContent())!.match(/SH-\d{4}-0001/)![0];
  await page.goto("/invoices");
  await page.getByRole("button", { name: "Arkëto faturën " + number }).click();
  await page.getByRole("button", { name: "Regjistro arkëtimin" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: number })).toContainText("E paguar");
  await context.addCookies([{ name: "kontix-client", value: clientB, url: APP_URL }]);
  await page.goto("/invoices");
  await expect(page.getByText(number, { exact: true })).toHaveCount(0);
  await context.addCookies([
    { name: "kontix-mode", value: "business", url: APP_URL },
    { name: "kontix-business-company", value: clientA, url: APP_URL },
  ]);
  await page.goto("/sales");
  await expect(page.getByRole("listitem").filter({ hasText: number })).toContainText("E paguar");
});

