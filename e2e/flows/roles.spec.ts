import { expect, test } from "../fixtures";

const landings = { companyAdmin: "/business-summary", accountant: "/clients", owner: "/summary", platformAdmin: "/users" } as const;

for (const role of Object.keys(landings) as (keyof typeof landings)[]) {
  test(`signs in as the local ${role} fixture`, async ({ page, kontix }) => {
    await kontix.signIn(role);
    await expect(page).toHaveURL(new RegExp(`${landings[role]}$`));
  });
}
