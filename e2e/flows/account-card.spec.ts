import { expect,test } from "../fixtures";
import { formatMoney } from "../../src/lib/money";

test("account cards reconcile with the selected month's trial balance, including empty accounts",async({page,context,kontix})=>{
  await kontix.signIn("companyAdmin");
  await page.setViewportSize({width:390,height:844});
  await page.goto("/chart-of-accounts");
  const response=await context.request.get("/api/export/trial-balance");
  expect(response.ok()).toBe(true);
  const trial=(await response.text()).split(/\r?\n/);
  for(const code of ["2610","2410","4720"]){
    const closing=trial.find(row=>row.startsWith(code+","))?.split(",").at(-1)??"0.00";
    await page.goto("/account-card?account="+code);
    await expect(page.getByRole("heading",{name:"Kartela e llogarisë",exact:true})).toBeVisible();
    const row=page.getByRole("row").filter({hasText:"Saldo përfundimtare"});
    await expect(row.getByRole("cell").last()).toContainText(formatMoney(closing));
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  }
});

