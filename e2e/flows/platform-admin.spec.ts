import { randomBytes } from "node:crypto";
import type { Page } from "@playwright/test";
import { APP_URL } from "../environment";
import { expect, test } from "../fixtures";
import { failDocument } from "../worker";

const PAGES = [
  { path: "/users", title: "Përdoruesit" },
  { path: "/companies", title: "Kompanitë" },
  { path: "/background-jobs", title: "Punët në sfond" },
  { path: "/ai-usage", title: "Përdorimi i AI-së" },
];

/** The admin sees counts and dates: no euro sign and no amount such as 1 234,56 anywhere on the page. */
async function expectNoAmount(page: Page) {
  const text = await page.locator("main").innerText();
  expect(text).not.toContain("€");
  expect(text).not.toMatch(/\d,\d{2}(?!\d)/);
}

// S12 (#243): the platform admin's pages. Only the AI job's failure is done by e2e/worker.ts, as CI starts
// no AI service; the upload goes through the owner's own screen.
test("S12 · the platform admin sees the four pages, never an amount, and retries a failed job", async ({ page, context, kontix }) => {
  const fileName = `s12-${randomBytes(4).toString("hex")}.pdf`;
  await kontix.signIn("companyAdmin");
  await page.goto("/business-summary");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Fotografo faturën" }).click();
  await (await chooser).setFiles({ name: fileName, mimeType: "application/pdf", buffer: Buffer.from(`%PDF-1.4\n% ${fileName}\n%%EOF\n`) });
  await expect(page.getByText("U dërgua.")).toBeVisible();
  failDocument({ fileName, errorCode: "pdf_unreadable" });

  await context.clearCookies({ name: /^sb-/ });
  await kontix.signIn("platformAdmin");
  const menu = page.getByRole("navigation", { name: "Faqet", exact: true });
  for (const { path, title } of PAGES) {
    await menu.getByRole("link", { name: title }).click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();
    await expect(page.getByRole("table", { name: title })).toBeVisible();
    await expectNoAmount(page);
  }

  // Users and companies: the search, and real counts in the top bar.
  await page.goto("/users?q=accountant%40kontix.test");
  const users = page.getByRole("table", { name: "Përdoruesit" });
  await expect(users.getByRole("row")).toHaveCount(2);
  await expect(users).toContainText("E2E accountant");
  await page.goto("/companies");
  await page.getByLabel("Emri ose NUI").fill("300123456");
  await page.getByRole("button", { name: "Kërko", exact: true }).click();
  await expect(page).toHaveURL(/\/companies\?q=300123456$/);
  const companies = page.getByRole("table", { name: "Kompanitë" });
  await expect(companies.getByRole("row")).toHaveCount(2);
  await expect(companies).toContainText("Arberia Tech");
  await expect(page.locator(".shell-context-sub")).toHaveText(/^\d+ përdorues, \d+ kompani$/);

  // AI usage: the read counted above, with the daily limit next to it.
  await page.goto("/ai-usage");
  await expect(page.getByRole("row").filter({ hasText: "Arberia Tech" }).first()).toContainText("Brenda kufirit prej 50");

  // The failed job, through the filter, goes back to the queue.
  await page.goto("/background-jobs");
  await page.getByLabel("Statusi").selectOption("failed");
  await page.getByRole("button", { name: "Filtro" }).click();
  await expect(page).toHaveURL(/status=failed/);
  const jobs = page.getByRole("table", { name: "Punët në sfond" });
  const failed = jobs.getByRole("row").filter({ hasText: "pdf_unreadable" });
  await expect(failed).toHaveCount(1);
  await expect(failed).toContainText("Dështoi");
  await page.goto("/background-jobs");
  await failed.getByRole("button", { name: "Provo përsëri" }).click();
  await expect(failed).toHaveCount(0);
  const newest = jobs.getByRole("row").nth(1);
  await expect(newest).toContainText("Leximi i dokumentit");
  await expect(newest).toContainText("Në radhë");
  await expect(newest.getByRole("button")).toHaveCount(0);
});

for (const { role, home } of [{ role: "accountant", home: "/clients" }, { role: "owner", home: "/summary" }] as const) {
  test(`S12 · the local ${role} fixture can't open the admin pages, also with the admin mode cookie`, async ({ page, context, kontix }) => {
    await kontix.signIn(role);
    await page.getByRole("button", { name: /Shiko si/ }).click();
    await expect(page.getByRole("dialog").getByText("CEO i klientit", { exact: true })).toBeVisible();
    await expect(page.getByText("Admin i platformës", { exact: true })).toHaveCount(0);

    for (const { path, title } of PAGES) {
      await page.goto(path);
      await expect(page).toHaveURL(new RegExp(`${home}$`));
      await expect(page.getByRole("heading", { name: title, level: 1 })).toHaveCount(0);
      await context.addCookies([{ name: "kontix-mode", value: "admin", url: APP_URL }]);
      await page.goto(path);
      await expect(page).toHaveURL(new RegExp(`${home}$`));
    }
    // The cookie alone doesn't show the Admin menu on another page either, and it is put back.
    await context.addCookies([{ name: "kontix-mode", value: "admin", url: APP_URL }]);
    await page.goto("/journal");
    await expect(page).toHaveURL(new RegExp(`${home}$`));
    await expect(page.getByRole("link", { name: "Punët në sfond" })).toHaveCount(0);
    expect((await context.cookies(APP_URL)).find(({ name }) => name === "kontix-mode")?.value).not.toBe("admin");
  });
}

test("S12 · the admin pages fit a phone", async ({ page, kontix }) => {
  await kontix.signIn("platformAdmin");
  await page.setViewportSize({ width: 390, height: 844 });
  for (const { path, title } of PAGES) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  }
});
