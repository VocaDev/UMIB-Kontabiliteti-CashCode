// A1–A5 and the invitation part of A16 (#234, S11): a freelancer signs up, adds a client in the four steps,
// invites its CEO, who signs up from the link and sees only their own company. A revoked or used link is refused.
import { randomBytes } from "node:crypto";
import type { Browser, Page } from "@playwright/test";
import { APP_URL } from "../../environment";
import { confirmationLink, expect, fromNewAddress, test } from "../../fixtures";

const newEmail = () => `ceo-${randomBytes(6).toString("hex")}@kontix.test`;

async function addClient(page: Page, name: string, nui: string, vat: "Po" | "Jo") {
  await page.goto("/clients");
  await page.getByRole("link", { name: "Klient i ri" }).click();
  await page.getByLabel("Emri i biznesit").fill(name);
  await page.getByLabel("NUI", { exact: true }).fill(nui);
  await page.getByLabel("Lloji i biznesit").selectOption("services");
  await page.getByLabel("A jeni të regjistruar për TVSH?").selectOption({ label: vat });
  await page.getByRole("button", { name: "Krijo klientin" }).click();
  await expect(page).toHaveURL(/\/clients\/setup$/);
  await expect(page.getByRole("heading", { name: `${name}: hapat` })).toBeVisible();
  // The menu follows the new client at once, without a reload (#319 review).
  await expect(page.getByRole("navigation", { name: "Faqet" }).getByText(`Klienti i hapur: ${name}`)).toBeVisible();
}

async function inviteCeo(page: Page, email: string) {
  await page.getByLabel("Emaili i personit").fill(email);
  await page.getByRole("button", { name: "Dërgo ftesën" }).click();
  const answer = page.getByRole("status").filter({ hasText: email });
  await expect(answer).toBeVisible();
  const link = /https?:\/\/\S+\/ftesa\/[\da-f]{64}\?si=owner/.exec(await answer.innerText())?.[0];
  expect(link, "the link to copy").toBeTruthy();
  return new URL(link!).pathname + new URL(link!).search;
}

/** A person with no session, in a browser of their own. */
async function visitor(browser: Browser) {
  const context = await browser.newContext({ baseURL: APP_URL });
  await context.addCookies([{ name: "kontix-lang", value: "sq", url: APP_URL }]);
  return context.newPage();
}

async function signUpFromLink(page: Page, link: string, email: string) {
  await page.goto(link);
  await expect(page).toHaveURL(/\/kycu\?next=/);
  await page.getByRole("link", { name: /Krijo|Regjistrohu/ }).first().click();
  await page.getByLabel("Emri dhe mbiemri").fill("CEO i ftuar");
  await page.getByLabel("Email-i").fill(email);
  await page.getByLabel("Fjalëkalimi", { exact: true }).fill(randomBytes(24).toString("base64url"));
  await fromNewAddress(page, async () => {
    await page.getByRole("button", { name: "Krijo llogarinë" }).click();
    await expect(page.getByRole("heading", { name: "Kontrolloni email-in" })).toBeVisible();
  });
  await page.goto(await confirmationLink(email));
}

test("A1–A5, A16 · a freelancer adds a client and invites its CEO", async ({ page, browser, kontix }) => {
  test.setTimeout(120_000);
  await kontix.signUp("E2E Kontabilisti", "accountant");
  await addClient(page, "Klienti A SH.P.K.", "811000101", "Po");

  // Step 3: the opening balances are the client's, then the steps show them done.
  await expect(page.getByText("Mbetet", { exact: true })).toHaveCount(2);
  await page.getByRole("link", { name: "Hap Gjendjen fillestare" }).click();
  const bank = page.getByRole("textbox", { name: "Para në bankë", exact: true });
  await bank.fill("1200,00");
  await bank.press("Tab");
  await page.getByRole("button", { name: "Regjistro gjendjen fillestare" }).click();
  await expect(page.getByText(/Gjendja fillestare është regjistruar/)).toBeVisible();
  await page.goto("/clients/setup");
  await expect(page.getByText("Mbetet", { exact: true })).toHaveCount(1);

  // Step 4: the invitation is waiting, and its link is shown to copy.
  const email = newEmail();
  const link = await inviteCeo(page, email);
  await expect(page.getByText("Ftesa pret", { exact: true })).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: email })).toContainText("Pronar (CEO)");

  // The CEO signs up from the link, comes back to it and lands on the dashboard of that company.
  const ceo = await visitor(browser);
  await signUpFromLink(ceo, link, email);
  await expect(ceo.getByRole("heading", { name: "Klienti A SH.P.K. ju fton" })).toBeVisible();
  await ceo.getByRole("button", { name: "Prano ftesën" }).click();
  await expect(ceo).toHaveURL(/\/summary$/);
  await expect(ceo.getByText("Klienti A SH.P.K.").first()).toBeVisible();

  // The link works once.
  await ceo.goto(link);
  await expect(ceo.getByText(/Kjo lidhje nuk vlen më/)).toBeVisible();

  // The freelancer sees the CEO in the list, and the step is done.
  await page.reload();
  await expect(page.getByText("Ftesa pret", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Mbetet", { exact: true })).toHaveCount(0);
  await expect(page.getByText("CEO i ftuar", { exact: true })).toBeVisible();

  // A16: a second client stays invisible to the CEO of the first, also with its id in the cookie.
  await addClient(page, "Klienti B SH.P.K.", "811000102", "Jo");
  const clientB = (await page.context().cookies()).find((cookie) => cookie.name === "kontix-client")?.value;
  expect(clientB).toMatch(/^[\da-f-]{36}$/);
  await ceo.context().addCookies([{ name: "kontix-business-company", value: clientB!, url: APP_URL }]);
  await ceo.goto("/summary");
  await expect(ceo.getByText("Klienti A SH.P.K.").first()).toBeVisible();
  await expect(ceo.getByText(/Klienti B/)).toHaveCount(0);
  await ceo.context().close();
});

test("S11 · a revoked invitation is refused", async ({ page, browser, kontix }) => {
  test.setTimeout(90_000);
  await kontix.signUp("E2E Kontabilisti", "accountant");
  await addClient(page, "Klienti C SH.P.K.", "811000103", "Jo");
  const email = newEmail();
  const link = await inviteCeo(page, email);
  const row = page.getByRole("listitem").filter({ hasText: email });
  await row.getByRole("button", { name: "Anulo" }).click();
  await expect(row).toHaveCount(0);
  await expect(page.getByText("Ftesa pret", { exact: true })).toHaveCount(0);

  const ceo = await visitor(browser);
  await signUpFromLink(ceo, link, email);
  await expect(ceo.getByText(/Kjo lidhje nuk vlen më/)).toBeVisible();
  await expect(ceo.getByRole("button", { name: "Prano ftesën" })).toHaveCount(0);
  await ceo.context().close();
});
