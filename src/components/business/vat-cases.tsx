import { Money } from "@/components/ui";
import { getCaseAccounts, listVatCases, type VatCaseRow } from "@/modules/vat-cases";
import { PeriodPage } from "./data-page";
import { formatDate, monthName, type T } from "./i18n";
import { Note, PageHeader, Section } from "./parts";
import { VatCaseFlow } from "./vat-cases-flow";

// "TVSH: raste të veçanta" (#217), design/index.html V.bvatx: plain questions lead to the VAT rule of a purchase
// from abroad or a sale without VAT, and the month's cases are listed below. The VAT rules, the entry and every
// check are in the database (vat_case_preview, post_vat_case); the admin and the accountant book the cases, the
// owner sees what was booked. A company that isn't VAT-registered is sent to its accountant.

/** The month's booked cases: the document, the partner, the kind of case, the amount and its VAT. */
function CaseTable({ cases, caption, t }: { cases: VatCaseRow[]; caption: string; t: T }) {
  const cell = "py-2 pl-3 text-right tabular-nums";
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm sm:min-w-[40rem]">
        <caption className="sr-only">{caption}</caption>
        <thead><tr className="text-xs text-ink-2">
          <th scope="col" className="pb-1 text-left font-medium max-sm:hidden">{t("vatCases.col.date")}</th>
          <th scope="col" className="pb-1 pl-3 text-left font-medium">{t("vatCases.col.document")}</th>
          <th scope="col" className="pb-1 pl-3 text-left font-medium max-sm:hidden">{t("vatCases.col.kind")}</th>
          <th scope="col" className="pb-1 pl-3 text-right font-medium">{t("vatCases.col.base")}</th>
          <th scope="col" className="pb-1 pl-3 text-right font-medium">{t("vatCases.col.vat")}</th>
        </tr></thead>
        <tbody>{cases.map((c) => (
          <tr key={c.entryId} className="border-t border-rule align-top">
            <td className="py-2 max-sm:hidden">{formatDate(c.entryDate)}</td>
            <td className="py-2 pl-3 wrap-anywhere">
              {c.documentNo} · {c.partnerName}
              <span className="block text-xs text-ink-3">{c.entryNo}<span className="sm:hidden"> · {formatDate(c.entryDate)} · {t(`vatCases.kind.${c.kind}`)}</span></span>
            </td>
            <td className="py-2 pl-3 max-sm:hidden">{t(`vatCases.kind.${c.kind}`)}</td>
            <td className={cell}><Money value={c.base} /></td>
            <td className={cell}><Money value={c.vat} /></td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

/** The questions and the case forms for the admin and the accountant, then the month's booked cases. */
export function VatCasesScreen() {
  return <PeriodPage titleKey="nav.vatSpecialCases" render={async (context, { t }) => {
    const { db, company, period, role } = context;
    const cases = await listVatCases(db, company.id, period.id);
    const label = monthName(t, period);
    const books = company.vat_registered && role !== "owner";
    const accounts = books ? await getCaseAccounts(db, company.id) : [];
    return (
      <>
        <PageHeader title={t("nav.vatSpecialCases")} lede={t("vatCases.lede")} />
        {!company.vat_registered && <Note tone="warn">{t("vatCases.notRegistered", { company: company.name })}</Note>}
        {company.vat_registered && role === "owner" && <Note>{t("vatCases.ownerNote")}</Note>}
        {books && <VatCaseFlow companyId={company.id} accounts={accounts}
          firstDay={`${period.year}-${String(period.month).padStart(2, "0")}-01`} />}

        <Section title={t("vatCases.title", { month: label })} count={cases.length}>
          {cases.length === 0 ? <p className="text-ink-2">{t("vatCases.none", { month: label })}</p>
            : <CaseTable cases={cases} caption={t("vatCases.title", { month: label })} t={t} />}
        </Section>
        <p className="mt-(--gap-section) text-sm text-ink-2">{t("vatCases.method")}</p>
      </>
    );
  }} />;
}
