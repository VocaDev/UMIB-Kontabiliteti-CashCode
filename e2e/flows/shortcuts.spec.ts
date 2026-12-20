import { expect, test } from "../fixtures";

test("keyboard help opens with ? and closes with Escape", async ({ page, kontix }) => {
  await kontix.signIn("accountant");
  await page.goto("/clients");
  await page.keyboard.press("?");
  const help = page.getByRole("dialog", { name: "Shkurtoret e tastierës" });
  await expect(help).toBeVisible();
  await expect(help.getByText("Ctrl Shift K")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(help).toBeHidden();
  await page.keyboard.press("Control+Shift+k");
  await expect(page.locator(".shell-pop-search")).toBeFocused();
  await page.keyboard.type("gj");
  await expect(page).toHaveURL(/\/clients$/);
});
