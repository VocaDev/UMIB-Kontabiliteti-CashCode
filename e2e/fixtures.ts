import { expect, test as base, type Page } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { API_URL, APP_URL, MAIL_URL, ROLE_EMAILS } from "./environment";

type Role = keyof typeof ROLE_EMAILS;
type MailSummary = { ID: string; To: { Address: string }[] };

export async function confirmationLink(email: string) {
  let messageId: string | undefined;
  await expect.poll(async () => {
    const response = await fetch(`${MAIL_URL}/api/v1/messages`);
    if (!response.ok) return false;
    const { messages } = await response.json() as { messages: MailSummary[] };
    messageId = messages.find((mail) => mail.To.some(({ Address }) => Address === email))?.ID;
    return Boolean(messageId);
  }, { message: "Local signup email did not arrive", timeout: 20_000 }).toBe(true);

  const response = await fetch(`${MAIL_URL}/api/v1/message/${encodeURIComponent(messageId!)}`);
  if (!response.ok) throw new Error("Could not read the local signup email.");
  const { HTML } = await response.json() as { HTML: string };
  const origins = [APP_URL, API_URL];
  for (const match of HTML.matchAll(/href=["'](https?:\/\/[^"']+)["']/g)) {
    const url = new URL(match[1].replaceAll("&amp;", "&"));
    if (!origins.includes(url.origin)) continue;
    if (url.pathname === "/auth/v1/verify" || url.pathname === "/auth/confirm") return url.href;
  }
  throw new Error("The local signup email has no supported confirmation link.");
}

/**
 * Sends the sign-up form from an address of its own. The app limits the sign-ups per address
 * (src/modules/tenancy/rate-limits.ts), and without this every sign-up of the suite counts as one address.
 * Only around the form: the browser's own uploads to Supabase must not carry an extra header.
 */
export async function fromNewAddress(page: Page, submit: () => Promise<void>) {
  await page.setExtraHTTPHeaders({ "x-real-ip": `198.51.100.${randomBytes(1)[0]}-${randomBytes(4).toString("hex")}` });
  await submit();
  await page.setExtraHTTPHeaders({});
}

async function signUp(page: Page, fullName: string, mode: "business" | "accountant" = "business") {
  const email = `signup-${randomBytes(8).toString("hex")}@kontix.test`;
  const password = randomBytes(24).toString("base64url");
  await page.goto(`/regjistrohu?mode=${mode}`);
  await page.getByLabel("Emri dhe mbiemri").fill(fullName);
  await page.getByLabel("Email-i").fill(email);
  await page.getByLabel("Fjalëkalimi", { exact: true }).fill(password);
  await fromNewAddress(page, async () => {
    await page.getByRole("button", { name: "Krijo llogarinë" }).click();
    await expect(page.getByRole("heading", { name: "Kontrolloni email-in" })).toBeVisible();
  });
  await page.goto(await confirmationLink(email)).catch(() => { throw new Error("Local signup confirmation could not be opened."); });
}

async function signIn(page: Page, role: Role) {
  const password = process.env.KONTIX_E2E_ROLE_PASSWORD;
  if (!password) throw new Error("The local role fixtures were not prepared.");
  await page.goto("/kycu");
  await page.getByLabel("Email-i").fill(ROLE_EMAILS[role]);
  await page.getByLabel("Fjalëkalimi", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Kyçu", exact: true }).click();
  await expect(page).not.toHaveURL(/\/kycu(?:\?|$)/);
  if (role === "platformAdmin") {
    await page.goto("/clients");
    const option = page.getByRole("dialog").getByRole("button", { name: "Admin i platformës", exact: true });
    // A server-rendered switcher can be visible before hydration. Wait for a real dialog.
    await expect(async () => {
      if (!await option.isVisible()) await page.getByRole("button", { name: /Shiko si/ }).click();
      await expect(option).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 10_000 });
    await option.click();
    await expect(page).toHaveURL(/\/users$/);
  }
}

async function createCompany(page: Page, company: { name: string; nui: string; vatRegistered: boolean }) {
  await page.goto("/kompania-e-re");
  await page.getByLabel("Emri i biznesit").fill(company.name);
  await page.getByLabel("NUI", { exact: true }).fill(company.nui);
  await page.getByLabel("Lloji i biznesit").selectOption("services");
  await page.getByRole("radio", { name: company.vatRegistered ? "Po" : "Jo", exact: true }).check();
  await page.getByRole("button", { name: "Krijo kompaninë" }).click();
  await expect(page).toHaveURL(/\/business-summary$/);
}

export const test = base.extend<{
  kontix: {
    signUp: (name: string, mode?: "business" | "accountant") => Promise<void>;
    signIn: (role: Role) => Promise<void>;
    createCompany: (company: Parameters<typeof createCompany>[1]) => Promise<void>;
  };
}>({
  kontix: async ({ page, context }, provide) => {
    await context.addCookies([{ name: "kontix-lang", value: "sq", url: APP_URL }]);
    await provide({
      signUp: (name, mode) => signUp(page, name, mode),
      signIn: (role) => signIn(page, role),
      createCompany: (company) => createCompany(page, company),
    });
  },
});

export { expect };
