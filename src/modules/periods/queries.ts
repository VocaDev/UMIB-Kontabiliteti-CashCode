import { cache } from "react";
import { cookies } from "next/headers";
import { readRows } from "@/lib/supabase/read";
import { resolveCompany } from "@/modules/tenancy/queries";
import { periodKey, type AccountingPeriod } from "./calendar";
import { BUSINESS_PERIOD_COOKIE } from "@/components/shell/preferences";

export const resolveBusinessPeriod = cache(async () => {
  const context = await resolveCompany();
  if (context.status !== "ready") return context;
  const { db, company } = context;

  const periods = await readRows<AccountingPeriod>((from, to) => db.from("periods")
    .select("id,year,month,status").eq("company_id", company.id)
    .order("year", { ascending: false }).order("month", { ascending: false }).range(from, to));
  if (!periods.length) return { status: "noPeriod" } as const;

  const selected = (await cookies()).get(BUSINESS_PERIOD_COOKIE)?.value;
  let period = periods.find((row) => periodKey(row) === selected);
  if (!period) {
    const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Belgrade", dateStyle: "short" }).format(new Date());
    const { data, error } = await db.from("journal_entries").select("period_id")
      .eq("company_id", company.id).lte("entry_date", today)
      .order("entry_date", { ascending: false }).limit(1).maybeSingle();
    if (error) throw error;
    period = periods.find((row) => row.id === data?.period_id)
      ?? periods.find((row) => periodKey(row) <= today.slice(0, 7))
      ?? periods.at(-1)!;
  }

  return { ...context, period, periods };
});

export type PeriodContext = Extract<Awaited<ReturnType<typeof resolveBusinessPeriod>>, { status: "ready" }>;
