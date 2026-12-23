// The quarter of a small business (#392), on Muaji and on Periudhat, for the quarter of the chosen month: the tax on the
// income received (form QS or IS), and the sales and purchase books of a business without VAT.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { StatusTag } from "../ui";
import { formatMoney, fromCents } from "../../lib/money";
import { todayInKosovo } from "../../modules/invoices/payment";
import type { PeriodContext } from "../../modules/periods/queries";
import { quarterDays } from "../../modules/quarter/calc";
import { getSmallQuarter, getTaxStatus, totalIncome, type SmallQuarter } from "../../modules/quarter/queries";
import { ExportLink } from "./export-link";
import { formatDate, type T } from "./i18n";
import { Eur, List, Note, Row, Section } from "./parts";
import { QuarterForm } from "./quarter-form";

export async function Quarter({ context, t }: { context: PeriodContext; t: T }) {
  const { company, period, role } = context;
  const { small, legalForm } = await getTaxStatus(context);
  if (!small && company.vat_registered) return null;
  const { quarter, dueDate } = quarterDays(period);
  return <>
    {small && <QuarterTax key={`${company.id}-${period.year}-${quarter}`} data={await getSmallQuarter(context, legalForm)} companyId={company.id}
      canDeclare={role !== "owner"} today={todayInKosovo()} t={t} />}
    {!company.vat_registered && <Section title={t("quarter.books.title", { quarter, year: period.year })}>
      <p className="mb-3 text-sm text-ink-2">{t("quarter.books.help", { date: formatDate(dueDate) })}</p>
      <div className="flex flex-wrap gap-2">
        <ExportLink path="/api/export/vat-books" params={{ book: "sales" }} period={period}>{t("export.salesBook")}</ExportLink>
        <ExportLink path="/api/export/vat-books" params={{ book: "purchases" }} period={period}>{t("export.purchaseBook")}</ExportLink>
        <ExportLink path="/api/export/vat-books" params={{ book: "sales", format: "xlsx" }} period={period}>{t("export.salesBookExcel")}</ExportLink>
        <ExportLink path="/api/export/vat-books" params={{ book: "purchases", format: "xlsx" }} period={period}>{t("export.purchaseBookExcel")}</ExportLink>
      </div>
      {!small && <p className="mt-3 text-sm text-ink-2">{t("quarter.books.settings")}</p>}
    </Section>}
  </>;
}

export function QuarterTax({ data, companyId, canDeclare, today, t }: { data: SmallQuarter; companyId: string; canDeclare: boolean; today: string; t: T }) {
  const { year, quarter, last, dueDate, legalForm, income, rates, limit, yearIncome, declared } = data;
  const zero = BigInt(0);
  const received = totalIncome(income);
  const form = t(`quarter.form.${declared?.legalForm ?? legalForm}`);
  return (
    <Section title={t("quarter.title", { quarter, year, form })}>
      <p className="mb-3 text-sm text-ink-2">{t("quarter.help")}</p>
      {yearIncome > limit && <Note>{t("quarter.overLimit", { income: formatMoney(yearIncome), limit: formatMoney(limit) })}</Note>}
      {declared ? <>
        <List>
          {(["trade", "services", "rent"] as const).filter((kind) => declared[kind] > zero).map((kind) =>
            <Row key={kind} aside={<Eur value={declared[kind]} />}>{t(`quarter.declared.${kind}`)}</Row>)}
          <Row aside={<Eur value={declared.tax} />}>{t("quarter.tax")}</Row>
          {declared.legalForm === "individual" && <Row aside={<Eur value={declared.pension} />}>{t("quarter.pension")}</Row>}
          <Row aside={<StatusTag tone="ok">{t("filing.done")}</StatusTag>}>
            <span className="block font-semibold">{t("quarter.toPay", { date: formatDate(dueDate) })}: {formatMoney(declared.tax + declared.pension)} €</span>
            <span className="block text-sm text-ink-2">{t(declared.entryId ? "quarter.declared.help" : "quarter.declared.nothing")}</span>
          </Row>
        </List>
        {received !== declared.received && <Note>{t(declared.entryId ? "quarter.changed" : "quarter.changedNothing", { now: formatMoney(received), then: formatMoney(declared.received) })}</Note>}
      </> : null}
      {/* A quarter declared without anything to pay posted nothing, so it can simply be declared again. */}
      {(!declared || (!declared.entryId && received !== declared.received)) && <QuarterForm companyId={companyId} year={year} quarter={quarter} legalForm={legalForm}
        income={{ products: fromCents(income.products), services: fromCents(income.services), other: fromCents(income.other), debts: fromCents(income.debts) }}
        rates={{ trade: String(rates.trade), services: String(rates.services), rent: String(rates.rent), rentDeduction: String(rates.rentDeduction),
          minimum: String(rates.minimum), pensionDivisor: String(rates.pensionDivisor), pensionMinimum: String(rates.pensionMinimum),
          minimumWage: rates.minimumWage === null ? null : String(rates.minimumWage) }}
        dueDate={formatDate(dueDate)} notYet={today <= last ? formatDate(last) : null} canDeclare={canDeclare} />}
    </Section>
  );
}
