import { expect, test } from "../fixtures";

// "Verifiko tani" shows its last run (#327, F17), on the accountant's screen and on the CEO's.
for (const role of ["companyAdmin", "accountant", "owner"] as const) {
  test(`Verifiko shows the check and its entry count to the local ${role} fixture`, async ({ page, kontix }) => {
    await kontix.signIn(role);
    await page.goto("/verification");
    const check = page.getByRole("status").filter({ hasText: "Regjistrime të kontrolluara" });
    await expect(check).toContainText("Kontrolluar më");
    const entries = Number((await page.getByRole("heading", { name: /^Zinxhiri/ }).innerText()).match(/\d+/)?.[0]);
    expect(entries).toBeGreaterThan(0);

    await page.getByRole("button", { name: "Verifiko tani" }).click();
    await expect(check).toContainText("Kontrolluar tani");
    await expect(check).toContainText(`Regjistrime të kontrolluara: ${entries}`);
    await expect(check).toContainText("Në rregull");
  });
}
