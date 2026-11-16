import { getChart } from "@/modules/ledger/queries";
import { balanceSheet, profitAndLoss } from "@/modules/ledger/figures";
import type { PeriodContext } from "@/modules/periods/queries";

export async function getReports(context: PeriodContext) {
  const chart = await getChart(context);
  return { chart, pl: profitAndLoss(chart.balances), balance: balanceSheet(chart.balances) };
}
