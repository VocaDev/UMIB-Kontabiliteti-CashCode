import { getActiveOpening, getOpeningDate, getOpeningLines } from "@/modules/ledger/opening-queries";
import { CompanyPage } from "./data-page";
import { formatDate } from "./i18n";
import { OpeningForm } from "./opening-form";
import { Eur, List, Note, PageHeader, Row } from "./parts";

export function OpeningScreen() {
  return <CompanyPage titleKey="opening.title" render={async ({ db, company, role }, { lang, t }) => {
    const entry = await getActiveOpening(db, company.id);
    const header = <PageHeader title={t("opening.title")} lede={t("opening.lede", { company: company.name })} />;

    if (entry) {
      const lines = await getOpeningLines(db, company.id, entry.id);
      return (
        <>
          {header}
          <Note>{t("opening.posted", { entryNo: entry.entryNo, date: formatDate(entry.entryDate) })}</Note>
          <div className="mt-4"><List>
            {lines.map((line) => (
              <Row key={line.code} aside={<Eur value={line.debit > BigInt(0) ? line.debit : line.credit} />}>
                <span className="block font-medium">{line.code} {lang === "sq" ? line.nameSq : line.nameEn}</span>
                <span className="block text-sm text-ink-2">{t(line.debit > BigInt(0) ? "opening.debit" : "opening.credit")}</span>
              </Row>
            ))}
          </List></div>
        </>
      );
    }

    if (role === "owner") return <>{header}<Note tone="warn">{t("opening.noRole")}</Note></>;
    const date = await getOpeningDate(db, company.id);
    if (!date) return <>{header}<Note tone="warn">{t("opening.noPeriod")}</Note></>;
    return <>{header}<OpeningForm companyId={company.id} date={formatDate(date)} /></>;
  }} />;
}
