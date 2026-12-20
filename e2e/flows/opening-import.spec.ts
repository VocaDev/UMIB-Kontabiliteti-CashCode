import { expect,test } from "../fixtures";
import { finishOpeningImport } from "../worker";
import { kosovoToday } from "../environment";

test("opening-balances import previews invalid and valid rows, cancels, then posts once",async({page,context,kontix})=>{
  test.slow();
  await kontix.signUp("E2E Import");
  await kontix.createCompany({name:"E2E Import SH.P.K.",nui:"811000242",vatRegistered:true});
  await page.setViewportSize({width:390,height:844});
  const period=kosovoToday().slice(0,4)+"-01";
  const url="/api/export/journal?period="+period;
  async function preview(fileName:string,code:string,amount:string){
    const csv="code,debit,credit,partner_nui\n"+code+","+amount+",,\n3010,,"+amount+",\n";
    await page.goto("/import-export/opening-balances");
    await page.locator('input[type="file"]').setInputFiles({name:fileName,mimeType:"text/csv",buffer:Buffer.from(csv)});
    await page.getByRole("button",{name:"Lexo skedarin"}).click();
    await expect(page.getByText("Po lexohet "+fileName)).toBeVisible();
    finishOpeningImport({companyNui:"811000242",fileName,csv});
    await expect(page.getByRole("button",{name:"Konfirmo"})).toBeVisible();
  }
  await preview("opening-invalid.csv","9999","1000.00");
  await expect(page.getByText(/Rreshti 2:.*nuk njihet/)).toBeVisible();
  await expect(page.getByRole("button",{name:"Konfirmo"})).toBeDisabled();
  await page.getByRole("button",{name:"Anulo"}).click();
  expect(await (await context.request.get(url)).text()).not.toContain("Gjendja fillestare");
  await preview("opening-cancel.csv","2610","1200.00");
  await page.getByRole("button",{name:"Anulo"}).click();
  expect(await (await context.request.get(url)).text()).not.toContain("Gjendja fillestare");
  await preview("opening-valid.csv","2610","1350.50");
  await page.getByRole("button",{name:"Konfirmo"}).click();
  await expect(page.getByText("Gjendja fillestare u regjistrua: 2 rreshta.")).toBeVisible();
  const journal=await context.request.get(url);expect(journal.ok()).toBe(true);
  expect(await journal.text()).toContain("Gjendja fillestare");
  for(const path of ["/api/export/trial-balance","/api/export/account-card?account=2610","/api/export/vat-books?book=sales"]){
    const response=await context.request.get(path+(path.includes("?")?"&":"?")+"period="+period);
    expect(response.ok()).toBe(true);expect(response.headers()["content-type"]).toContain("csv");
  }
  const workbook=await context.request.get("/api/export/vat-books?book=sales&format=xlsx&period="+period);
  expect(workbook.ok()).toBe(true);expect((await workbook.body()).subarray(0,2).toString()).toBe("PK");
  await context.clearCookies();
  await kontix.signIn("accountant");
  await page.goto("/import-export");
  await expect(page.getByRole("button",{name:"Krijo kopjen"})).toHaveCount(0);
});

