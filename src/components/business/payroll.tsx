import { Money } from "@/components/ui";
import { formatMoney, sumCents, toCents } from "@/lib/money";
import { getPayrollAccounts, getPayrollMonth, getPayrollRates, listEmployees, ratesOn, type PayrollErrorCode, type PayrollMonth } from "@/modules/payroll";
import { nextWorkingDay } from "../../modules/periods/calendar"; // relative: vitest has no "@/" alias
import { PeriodPage } from "./data-page";
import { formatDate, monthName, type T } from "./i18n";
import { Eur, List, Note, PageHeader, Row, Section } from "./parts";
import { AddEmployee, EditEmployee, PostPayroll } from "./payroll-forms";

// "Pagat" (#215), design/index.html V.bpay: the month's employees with their amounts, what is paid and when,
// the entry it makes, and every employee. The amounts come from payroll_preview, so the screen shows what
// post_payroll would post (or what it posted). Writing is for the admin and the accountant.

/** 5000 thousandths → "5", 6500 → "6,5". */
const percent = (milli: bigint) => {
  const fraction = (milli % BigInt(1000)).toString().padStart(3, "0").replace(/0+$/, "");
  return `${milli / BigInt(1000)}${fraction ? `,${fraction}` : ""}`;
};

const lastDay = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);

/** Why the month can't be posted now, or null. The database checks all of it again. */
function blockedBy(month: PayrollMonth, role: string): PayrollErrorCode | null {
  if (role === "owner") return "notAllowed";
  if (month.status === "sealed") return "sealed";
  return month.people.length === 0 ? "nobodyToPay" : null;
}

function BookLines({ month, names, t, lang }: { month: PayrollMonth; names: Map<string, [string, string]>; t: T; lang: string }) {
  const { gross, employerPension, net, wageTax, employeePension } = month.totals;
  const lines: [string, bigint, bigint][] = [
    ["6100", toCents(gross), BigInt(0)], ["6110", toCents(employerPension), BigInt(0)], ["4110", BigInt(0), toCents(net)],
    ["4210", BigInt(0), toCents(wageTax)], ["4310", BigInt(0), sumCents([employeePension, employerPension])],
  ];
  return (
    <div className="overflow-hidden rounded-(--r-lg) border border-rule-2"><table className="w-full table-fixed text-sm [&_thead]:bg-head [&_thead_th]:py-1.5 [&_tr>*:first-child]:pl-4 [&_tr>*:last-child]:pr-4">
      <caption className="sr-only">{t("payroll.books")}</caption>
      <thead><tr className="text-[13px] text-ink-2">
        <th scope="col" className="w-1/2 text-left font-medium">{t("books.account")}</th>
        <th scope="col" className="text-right font-medium">{t("books.debit")}</th>
        <th scope="col" className="text-right font-medium">{t("books.credit")}</th>
      </tr></thead>
      <tbody>{lines.map(([code, debit, credit]) => (
        <tr key={code} className="border-t border-rule align-middle">
          <td className="py-1 pr-2 wrap-anywhere">{code} {names.get(code)?.[lang === "sq" ? 0 : 1]}</td>
          <td className="py-1 text-right"><Money value={debit > BigInt(0) ? debit : null} /></td>
          <td className="py-1 text-right"><Money value={credit > BigInt(0) ? credit : null} /></td>
        </tr>
      ))}</tbody>
    </table></div>
  );
}

export function PayrollScreen() {
  return <PeriodPage titleKey="nav.salaries" render={async (context, { t, lang }) => {
    const { db, company, period, role } = context;
    const [month, employees, rateRows, accounts] = await Promise.all([getPayrollMonth(db, period.id),
      listEmployees(db, company.id), getPayrollRates(db), getPayrollAccounts(db, company.id)]);
    if (!month) return <><PageHeader title={t("nav.salaries")} /><p role="alert" className="text-bad">{t("data.error")}</p></>;

    const label = monthName(t, period);
    const last = lastDay(period.year, period.month);
    const forms = { label, firstDay: `${last.slice(0, 8)}01`, lastDay: last, rates: rateRows };
    const rates = ratesOn(rateRows, last);
    const canWrite = role !== "owner";
    const { totals } = month;
    const names = new Map(accounts.map((a) => [a.code, [a.nameSq, a.nameEn] as [string, string]]));
    // The database gives the 15th; on a weekend it is the next working day, as on Afatet.
    const due = (kind: "wm" | "cm") => {
      const day = month.payments.find((p) => p.kind === kind)?.due;
      return day && nextWorkingDay(day);
    };
    // On a phone: name, gross and net. The pensions and the tax are in the totals and in "Çka paguani".
    const hide = (i: number) => (i === 1 || i === 2 || i === 4 ? "max-sm:hidden" : i === 3 ? "max-sm:pr-4" : "");
    const cell = (i: number) => `py-2 text-right tabular-nums ${hide(i)}`;
    return (
      <>
        <PageHeader title={t("nav.salaries")} lede={t("payroll.lede")}>
          {month.runId === null && <PostPayroll periodId={period.id} month={label} count={month.people.length}
            gross={formatMoney(totals.gross)} blocked={blockedBy(month, role)} />}
        </PageHeader>
        {rates && <Note>{t("payroll.rates", { employee: percent(rates.employeePension), employer: percent(rates.employerPension),
          bands: rates.bands.map((b) => t("payroll.band", { rate: percent(b.rate), from: formatMoney(b.from) })).join(", ") })}</Note>}
        {month.runId !== null && <Note>{t("payroll.posted", { month: label })}</Note>}
        {month.runId === null && month.status === "sealed" && <Note tone="warn">{t("data.periodSealed", { month: label })}</Note>}

        <Section title={t("payroll.people", { month: label })} count={month.people.length}>
          {month.people.length === 0 ? <p className="text-sm text-ink-2">{t("payroll.nobody", { month: label })}</p> : (
            <div className="overflow-x-auto rounded-(--r-lg) border border-rule-2">
              <table className="w-full text-sm [&_thead]:bg-head [&_thead_th]:py-1.5 [&_tr>*:first-child]:pl-4 [&_tr>*:last-child]:pr-4 sm:min-w-[40rem]">
                <caption className="sr-only">{t("payroll.people", { month: label })}</caption>
                <thead><tr className="text-[13px] text-ink-2">
                  <th scope="col" className="text-left font-medium">{t("payroll.col.name")}</th>
                  {(["gross", "pension", "tax", "net", "employer"] as const).map((c, i) =>
                    <th key={c} scope="col" className={`text-right font-medium ${hide(i)}`}>{t(`payroll.col.${c}`)}</th>)}
                </tr></thead>
                <tbody>{month.people.map((p) => (
                  <tr key={p.employeeId} className="border-t border-rule align-middle">
                    <td className="py-2 pr-2 wrap-anywhere">{p.name}
                      {p.belowMinimum && month.minimumWage && <span className="block text-[13px] text-warn">
                        {t("payroll.belowMinimum", { amount: formatMoney(month.minimumWage) })}</span>}</td>
                    {[p.gross, p.employeePension, p.wageTax, p.net, p.employerPension].map((v, i) =>
                      <td key={i} className={cell(i)}><Money value={toCents(v)} /></td>)}
                  </tr>
                ))}</tbody>
                <tfoot><tr className="border-t border-rule-2 font-medium">
                  <th scope="row" className="py-2 text-left">{t("business.total")}</th>
                  {[totals.gross, totals.employeePension, totals.wageTax, totals.net, totals.employerPension].map((v, i) =>
                    <td key={i} className={cell(i)}><Money value={toCents(v)} /></td>)}
                </tr></tfoot>
              </table>
            </div>
          )}
        </Section>

        {month.people.length > 0 && <div className="grid gap-x-10 lg:grid-cols-2">
          <Section title={t("payroll.pay.title")}>
            <List>
              <Row aside={<Eur value={toCents(totals.net)} />}>{t("payroll.pay.net")}</Row>
              <Row aside={<Eur value={toCents(totals.wageTax)} />}>{t("payroll.pay.wm")}
                {due("wm") && <span className="block text-[13px] text-ink-3">{t("payroll.pay.due", { date: formatDate(due("wm")!) })}</span>}</Row>
              <Row aside={<Eur value={sumCents([totals.employeePension, totals.employerPension])} />}>{t("payroll.pay.cm")}
                {due("cm") && <span className="block text-[13px] text-ink-3">{t("payroll.pay.due", { date: formatDate(due("cm")!) })}</span>}</Row>
              <Row aside={<b><Eur value={sumCents([totals.gross, totals.employerPension])} /></b>}><b>{t("payroll.pay.cost")}</b></Row>
            </List>
          </Section>
          <Section title={t("payroll.books")}><BookLines month={month} names={names} t={t} lang={lang} /></Section>
        </div>}

        <Section title={t("payroll.employees")} count={employees.length}>
          {canWrite && <div className="mb-3"><AddEmployee companyId={company.id} month={forms} /></div>}
          {employees.length > 0 && <List>{employees.map((e) => (
            <Row key={e.id} aside={canWrite && <EditEmployee employee={e} month={forms} />}>
              <span className="font-medium wrap-anywhere">{e.name}</span>
              <span className="block text-sm text-ink-2">
                <Eur value={toCents(e.gross)} /> · {e.endDate
                  ? t("payroll.employee.until", { start: formatDate(e.startDate), end: formatDate(e.endDate) })
                  : t("payroll.employee.since", { start: formatDate(e.startDate) })}
              </span>
            </Row>
          ))}</List>}
        </Section>
      </>
    );
  }} />;
}
