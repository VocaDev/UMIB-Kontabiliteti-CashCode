import { serverT } from "@/components/business/i18n";
import { getCompany } from "@/lib/demo";

/** Above every page of a client's books: the demo has two seed companies, so clients share them. */
export async function DemoBooksNote({ companyId }: { companyId: string }) {
  const { t } = await serverT();
  const company = await getCompany(companyId);
  return <p className="mb-4 rounded-(--r) bg-info-bg px-3 py-2 text-xs text-ink-2">{t("firm.demoBooks", { company: company?.name ?? companyId })}</p>;
}
