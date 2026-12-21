import { BooksByMode } from "@/components/books/shared-url";
import { ReportsScreen } from "@/components/business/reports";
import { pageMetadata } from "@/components/business/i18n";
import { OwnerReportsScreen } from "@/components/ceo/reports";
import { readMode } from "@/components/shell/server";

export const generateMetadata = () => pageMetadata("nav.reports");

export default async function ReportsPage({ searchParams }: PageProps<"/reports">) {
  const { tab, account, pdf } = await searchParams;
  const pdfJob = typeof pdf === "string" ? pdf : undefined;
  if ((await readMode()) === "owner") {
    return <OwnerReportsScreen tab={typeof tab === "string" ? tab : undefined}
      accountCode={typeof account === "string" ? account : undefined} pdf={pdfJob} />;
  }
  // The open client gets the same reports as the own-business view (#226).
  return <BooksByMode modes={["firm"]} titleKey="nav.reports"><ReportsScreen official="/reports/official" pdf={pdfJob} /></BooksByMode>;
}
