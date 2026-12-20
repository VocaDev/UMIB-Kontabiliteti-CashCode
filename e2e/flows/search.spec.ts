import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures";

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

async function search(page: Page, term: string) {
  await page.keyboard.press("Control+k");
  await page.locator("#shell-search").fill(term);
  await expect(page.getByRole("option", { name: new RegExp(term) })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.keyboard.press("Enter");
}

test("Ctrl K opens a single partner by NUI and changes clients", async ({ page, kontix }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await kontix.signUp("E2E Kërkimi", "accountant");
  const b = await addClient(page, "Kërkimi B", "811000328");
  await addClient(page, "Kërkimi A", "811000329");
  await page.goto("/partners");
  await page.locator('input[name="name"]').fill("Partneri A");
  await page.locator('input[name="nui"]').fill("811000330");
  await page.getByRole("button", { name: "Ruaj partnerin" }).click();
  await expect(page.getByText("Partneri u ruajt.")).toBeVisible();
  await search(page, "811000330");
  await expect(page).toHaveURL(/partners\?partner=/);
  await expect(page.getByText("Partneri A", { exact: true })).toBeVisible();
  await search(page, "Kërkimi B");
  await expect(page).toHaveURL(/\/journal$/);
  await expect(page.getByRole("banner")).toContainText("Kërkimi B");
  expect((await page.context().cookies()).find((c) => c.name === "kontix-client")?.value).toBe(b);
});
