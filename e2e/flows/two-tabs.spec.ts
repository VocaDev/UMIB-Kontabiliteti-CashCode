import { randomBytes } from "node:crypto";
import type { BrowserContext, Page } from "@playwright/test";
import { APP_URL } from "../environment";
import { expect, test } from "../fixtures";

// #386: the open company is one cookie for every tab. When a second tab opens another company, the first
// tab must never write to it while its frame still names the first one: the write is refused and nothing
// is saved, or, after a reload, the frame names the company the entry lands in.

const nui = () => `81${String(randomBytes(4).readUInt32BE() % 10_000_000).padStart(7, "0")}`;
const today = () => new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Belgrade", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date());

async function cookie(context: BrowserContext, name: string) {
  return (await context.cookies(APP_URL)).find((c) => c.name === name)?.value ?? "";
}

/** What another tab does when it opens a company: it writes the shared cookie. */
async function openInOtherTab(context: BrowserContext, name: string, id: string) {
  const other = await context.newPage();
  await context.addCookies([{ name, value: id, url: APP_URL }]);
  await other.goto("/journal");
  return other;
}

async function fillEntry(page: Page, text: string) {
  await page.getByLabel("Data", { exact: true }).fill(today());
  await page.getByLabel("Data", { exact: true }).press("Tab");
  await page.getByLabel("Përshkrimi", { exact: true }).fill(text);
  await page.getByLabel("Rreshti 1: Llogaria").selectOption({ label: "2650 Arka" });
  await page.getByLabel("Debi", { exact: true }).first().fill("12,00");
  await page.getByLabel("Debi", { exact: true }).first().press("Tab");
  await page.getByLabel("Rreshti 2: Llogaria").selectOption({ label: "7010 Shitja e produkteve" });
  await page.getByLabel("Kredi", { exact: true }).nth(1).fill("12,00");
  await page.getByLabel("Kredi", { exact: true }).nth(1).press("Tab");
}

/** Tab 1 has company A's form open; tab 2 opens B; tab 1 presses "Posto". */
async function refusedThenPosted(page: Page, context: BrowserContext, companyCookie: string,
  a: { id: string; name: string }, b: { id: string; name: string }, frameNames: (page: Page, name: string) => Promise<void>) {
  const run = randomBytes(3).toString("hex");
  await context.addCookies([{ name: companyCookie, value: a.id, url: APP_URL }]);
  await page.goto("/journal/new");
  await frameNames(page, a.name);
  await fillEntry(page, `E2E #386 ${run}`);

  const other = await openInOtherTab(context, companyCookie, b.id);
  await frameNames(other, b.name);

  // Nothing is sent: the frame says why, the form keeps what was typed.
  await page.getByRole("button", { name: "Posto regjistrimin" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Keni hapur një kompani tjetër në një skedë tjetër" })).toBeVisible();
  await expect(page).toHaveURL(/\/journal\/new$/);
  await expect(page.getByLabel("Përshkrimi", { exact: true })).toHaveValue(`E2E #386 ${run}`);

  // After the reload the frame names B, and the entry lands in B, the company on the screen.
  await page.getByRole("button", { name: "Rifresko skedën" }).click();
  await frameNames(page, b.name);
  await page.goto("/journal/new");
  await fillEntry(page, `E2E #386 ${run} B`);
  await page.getByRole("button", { name: "Posto regjistrimin" }).click();
  await expect(page).toHaveURL(/\/journal$/);
  await expect(page.getByText(`E2E #386 ${run} B`)).toBeVisible();
  await expect(page.getByText(`E2E #386 ${run}`, { exact: true })).toHaveCount(0);

  // Company A has neither.
  await context.addCookies([{ name: companyCookie, value: a.id, url: APP_URL }]);
  await other.reload();
  await frameNames(other, a.name);
  await expect(other.getByText(`E2E #386 ${run}`)).toHaveCount(0);

  // Going to another page in a tab whose company changed elsewhere reloads its frame first.
  await page.getByRole("link", { name: "Regjistrimet" }).first().click();
  await frameNames(page, a.name);
  await other.close();
}

test("#386 · freelance: two tabs with two clients never post to the one the screen doesn't name", async ({ page, context, kontix }) => {
  test.setTimeout(120_000);
  await kontix.signUp("E2E Dy skeda", "accountant");
  const clients = [];
  for (const name of ["E2E Skeda A SH.P.K.", "E2E Skeda B SH.P.K."]) {
    await page.goto("/clients");
    await page.getByRole("link", { name: "Klient i ri" }).click();
    await page.getByLabel("Emri i biznesit").fill(name);
    await page.getByLabel("NUI", { exact: true }).fill(nui());
    await page.getByLabel("Lloji i biznesit").selectOption("services");
    await page.getByLabel("A jeni të regjistruar për TVSH?").selectOption({ label: "Jo" });
    await page.getByRole("button", { name: "Krijo klientin" }).click();
    await expect(page).toHaveURL(/\/clients\/setup$/);
    clients.push({ id: await cookie(context, "kontix-client"), name });
  }
  await refusedThenPosted(page, context, "kontix-client", clients[0], clients[1], async (tab, name) => {
    await expect(tab.getByRole("navigation", { name: "Faqet" }).getByText(`Klienti i hapur: ${name}`)).toBeVisible();
  });
});

test("#386 · Biznesi im: two tabs with two companies never post to the one the screen doesn't name", async ({ page, context, kontix }) => {
  test.setTimeout(120_000);
  await kontix.signUp("E2E Dy skeda biznes");
  const companies = [];
  for (const name of ["E2E Biznes A SH.P.K.", "E2E Biznes B SH.P.K."]) {
    await kontix.createCompany({ name, nui: nui(), vatRegistered: false });
    companies.push({ id: await cookie(context, "kontix-business-company"), name });
  }
  await refusedThenPosted(page, context, "kontix-business-company", companies[0], companies[1], async (tab, name) => {
    await expect(tab.getByRole("banner").getByText(name, { exact: true })).toBeVisible();
  });
});
