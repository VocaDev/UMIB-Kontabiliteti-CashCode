// #357, #302, #398 review: no made-up data, everyone's own name, one list of companies, and the small route
// and language fixes, on the built app.
import { randomBytes } from "node:crypto";
import type { Page } from "@playwright/test";
import { APP_URL, type ROLE_EMAILS } from "../environment";
import { expect, test } from "../fixtures";

const nui = () => `81${String(randomBytes(4).readUInt32BE() % 10_000_000).padStart(7, "0")}`;
const fitsThePhone = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

test("#357 · a new freelancer sees no made-up client, and every page leads to Klient i ri", async ({ page, kontix }) => {
  test.setTimeout(120_000);
  await kontix.signUp("E2E Pa klientë", "accountant");
  await page.setViewportSize({ width: 390, height: 844 });
  // Banka dhe arka and Pajtimi are tested with the bank pages (#237).
  for (const path of ["/clients", "/approve", "/documents", "/today", "/journal", "/journal/new", "/chart-of-accounts",
    "/chart-of-accounts/new", "/account-card", "/audit-trail", "/verification", "/invoices", "/partners", "/vat", "/periods",
    "/reports", "/import-export", "/opening-balances", "/clients/setup"]) {
    await page.goto(path);
    const main = page.getByRole("main");
    await expect(main.getByText("Nuk keni ende asnjë klient."), path).toBeVisible();
    await expect(main.getByRole("link", { name: "Klient i ri" }), path).toHaveCount(1);
    await expect(page.getByText(/Furra Dardania|Besnik Krasniqi|18 klientë|demo|shembull/i), path).toHaveCount(0);
    await fitsThePhone(page);
  }
  await expect(page.getByRole("banner")).toContainText("Klientë: 0");
  await page.getByRole("main").getByRole("link", { name: "Klient i ri" }).click();
  await expect(page.getByRole("heading", { name: "Klient i ri" })).toBeVisible();
  await expect(page.getByLabel("Emri i biznesit")).toBeVisible();
});

for (const role of ["companyAdmin", "accountant", "owner", "platformAdmin"] as const satisfies readonly (keyof typeof ROLE_EMAILS)[]) {
  test(`#357 · ${role} sees his own name, and "Shiko si" only as the platform admin`, async ({ page, kontix }) => {
    await kontix.signIn(role);
    await expect(page.locator(".shell-me-name")).toHaveText(`E2E ${role}`);
    await expect(page.getByRole("button", { name: /Shiko si/ })).toHaveCount(role === "platformAdmin" ? 1 : 0);
  });
}

test("#398 · an owner with two companies changes between them, with one there is only its name", async ({ page, kontix }) => {
  test.setTimeout(90_000);
  await kontix.signUp("E2E Dy kompani");
  const run = randomBytes(3).toString("hex");
  const [a, b] = [`E2E Parë ${run} SH.P.K.`, `E2E Dytë ${run} SH.P.K.`];
  await kontix.createCompany({ name: a, nui: nui(), vatRegistered: false });
  const top = page.getByRole("banner");
  await expect(top.getByText(a, { exact: true })).toBeVisible();
  await expect(top.getByRole("button", { name: a })).toHaveCount(0);

  await kontix.createCompany({ name: b, nui: nui(), vatRegistered: false });
  await top.getByRole("button", { name: b }).click();
  await page.getByRole("option", { name: a }).click();
  await expect(top.getByRole("button", { name: a })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Faqet" }).getByText(a)).toBeVisible();
});

test("#386 · a company left over from another account is put right, and the user can still write", async ({ page, context, kontix }) => {
  await kontix.signIn("companyAdmin");
  const stranger = "00000000-0000-4000-8000-000000000386";
  await context.addCookies([{ name: "kontix-business-company", value: stranger, url: APP_URL }]);
  await page.goto("/partners");
  const cookie = async () => (await context.cookies(APP_URL)).find((c) => c.name === "kontix-business-company")?.value;
  await expect.poll(cookie).not.toBe(stranger);
  await page.locator('input[name="name"]').fill(`Partneri ${randomBytes(3).toString("hex")}`);
  await page.getByRole("button", { name: "Ruaj partnerin" }).click();
  await expect(page.getByText("Partneri u ruajt.")).toBeVisible();
});

test("#386 · from a tab with another company, a PDF is refused with the reason and signing out works", async ({ page, context, kontix }) => {
  await kontix.signIn("companyAdmin");
  await page.goto("/business-reports");
  const pdf = page.getByRole("main").getByRole("button", { name: /PDF/ }).first();
  await expect(pdf).toBeVisible();
  // What another tab does when it opens a company.
  await context.addCookies([{ name: "kontix-business-company", value: "00000000-0000-4000-8000-000000000386", url: APP_URL }]);
  await pdf.click();
  await expect(page.getByRole("alert").filter({ hasText: "Keni hapur një kompani tjetër në një skedë tjetër" })).toBeVisible();
  await expect(pdf).toBeVisible();
  await page.getByRole("banner").getByRole("button", { name: "Çkyçu" }).click();
  await expect(page).toHaveURL(/\/kycu/);
});

test("#302 · the 404, the empty-field prompt and the two routes, in sq and en", async ({ page, context, kontix }) => {
  await kontix.signIn("companyAdmin");

  for (const path of ["/nuk-ekziston", "/nuk/ekziston/fare"]) {
    expect((await page.goto(path))?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Kjo faqe nuk u gjet" })).toBeVisible();
    await page.getByRole("link", { name: "Shko në faqen kryesore" }).click();
    await expect(page).toHaveURL(/\/business-summary$/);
  }
  // The developer page is closed in the built app.
  await page.goto("/components");
  await expect(page.getByRole("heading", { name: "Kjo faqe nuk u gjet" })).toBeVisible();
  await page.goto("/business-bank/new");
  await expect(page).toHaveURL(/\/business-bank\/import$/);

  const prompt = async (text: string, save: string) => {
    await page.goto("/partners");
    const name = page.locator('input[name="name"]');
    const button = page.getByRole("button", { name: save });
    // The first click can land before the page is interactive, so it is repeated until the prompt is ours.
    await expect(async () => {
      await button.click();
      expect(await name.evaluate((field: HTMLInputElement) => field.validationMessage)).toBe(text);
    }).toPass({ timeout: 10_000 });
    await name.fill("Partner");
    expect(await name.evaluate((field: HTMLInputElement) => field.validity.valid)).toBe(true);
  };
  await prompt("Plotësoni këtë fushë.", "Ruaj partnerin");
  await context.addCookies([{ name: "kontix-lang", value: "en", url: APP_URL }]);
  await prompt("Fill in this field.", "Save partner");
  await page.goto("/nuk-ekziston");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
});
