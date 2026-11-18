import { serverT } from "@/components/business/i18n";
import { getCompany } from "@/lib/demo";

/** Above every page of a client's books: the demo has two seed companies, so clients share them. */
export async function DemoBooksNote({ companyId }: { companyId: string }) {
  const { t } = await serverT();
  const company = await getCompany(companyId);
  return <p className="mb-4 rounded-(--r) bg-info-bg px-3 py-2 text-xs text-ink-2">{t("firm.demoBooks", { company: company?.name ?? companyId })}</p>;
}

/** Above the pages of a client whose books are read from the database: no demo data. */
export async function RealBooksNote({ company }: { company: string }) {
  const { t } = await serverT();
  return <p className="mb-4 rounded-(--r) bg-ok-bg px-3 py-2 text-xs text-ok">{t("ledger.realBooks", { company })}</p>;
}
