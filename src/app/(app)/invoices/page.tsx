import { readMode } from "@/components/shell/server";
import { PeriodPage } from "@/components/business/data-page";
import { PlaceholderPage } from "@/components/shell/placeholder-page";
import { pageMetadata } from "@/components/business/i18n";
import { OwnerInvoicesScreen } from "@/components/ceo/invoices";
import { InvoicesScreen } from "@/components/firm/invoices";

export const generateMetadata = () => pageMetadata("nav.invoices");

export default async function InvoicesPage({ searchParams }: PageProps<"/invoices">) {
  if ((await readMode()) === "owner") {
    const { tab, status, q, sort } = await searchParams;
    return <OwnerInvoicesScreen tab={typeof tab === "string" ? tab : undefined}
      filter={typeof status === "string" ? status : undefined} search={typeof q === "string" ? q : undefined}
      sortBy={typeof sort === "string" ? sort : undefined} />;
  }
  if (await readMode() !== "firm") return <PlaceholderPage titleKey="nav.invoices" />;
  return <PeriodPage titleKey="nav.invoices" render={(context, { t }) => <InvoicesScreen context={context} t={t} />} />;
}
