import { readMode } from "@/components/shell/server";
import { CompanyPage, PeriodPage } from "@/components/business/data-page";
import { Note, PageHeader } from "@/components/business/parts";
import { PlaceholderPage } from "@/components/shell/placeholder-page";
import { formatDate, pageMetadata } from "@/components/business/i18n";
import { OwnerInvoicesScreen } from "@/components/ceo/invoices";
import { InvoicesScreen } from "@/components/firm/invoices";

export const generateMetadata = () => pageMetadata("nav.invoices");

export default async function InvoicesPage({ searchParams }: PageProps<"/invoices">) {
  const { invoice } = await searchParams;
  if (typeof invoice === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(invoice) && await readMode() !== "admin") {
    return <CompanyPage titleKey="nav.invoices" render={async ({ db, company }, { t }) => {
      const { data, error } = await db.from("invoices").select("number,issue_date,partner:partners(name)")
        .eq("company_id", company.id).eq("status", "posted").eq("id", invoice).maybeSingle()
        .overrideTypes<{ number: string; issue_date: string; partner: { name: string } | null } | null, { merge: false }>();
      if (error) throw error;
      if (!data) return <Note>{t("search.empty")}</Note>;
      return <PageHeader title={data.number} lede={[company.name, data.partner?.name, formatDate(data.issue_date)].filter(Boolean).join(" · ")} />;
    }} />;
  }
  if ((await readMode()) === "owner") {
    const { tab, status, q, sort } = await searchParams;
    return <OwnerInvoicesScreen tab={typeof tab === "string" ? tab : undefined}
      filter={typeof status === "string" ? status : undefined} search={typeof q === "string" ? q : undefined}
      sortBy={typeof sort === "string" ? sort : undefined} />;
  }
  if (await readMode() !== "firm") return <PlaceholderPage titleKey="nav.invoices" />;
  return <PeriodPage titleKey="nav.invoices" render={(context, { t }) => <InvoicesScreen context={context} t={t} />} />;
}
