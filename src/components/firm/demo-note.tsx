import { serverT } from "@/components/business/i18n";
import { Note } from "@/components/business/parts";
import { getCompany } from "@/lib/demo";
import { resolveCompany } from "@/modules/tenancy/queries";

/** Above every page of a client's books: the demo has two seed companies, so clients share them. */
export async function DemoBooksNote({ companyId }: { companyId: string }) {
  const { t } = await serverT();
  // With a real client open (#226), say that this page doesn't show that client yet.
  const real = await resolveCompany().catch(() => null);
  if (real?.status === "ready") {
    return <p className="mb-4 rounded-(--r) bg-info-bg px-3 py-2 text-xs text-ink-2">{t("firm.demoBooksReal", { company: real.company.name })}</p>;
  }
  const company = await getCompany(companyId);
  return <p className="mb-4 rounded-(--r) bg-info-bg px-3 py-2 text-xs text-ink-2">{t("firm.demoBooks", { company: company?.name ?? companyId })}</p>;
}

/** Above the books of a real client (#226): what follows is that company's own data, not the demo. */
export async function RealBooksNote({ company }: { company: string }) {
  const { t } = await serverT();
  return <div className="mb-4"><Note>{t("firm.realBooks", { company })}</Note></div>;
}
