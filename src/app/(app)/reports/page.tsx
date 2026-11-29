import { ForModes } from "@/components/books/shared-url";
import { pageMetadata } from "@/components/business/i18n";
import { OwnerReportsScreen } from "@/components/ceo/reports";
import { ReportsScreen } from "@/components/firm/reports";
import { readMode } from "@/components/shell/server";

export const generateMetadata = () => pageMetadata("nav.reports");

export default async function ReportsPage() {
  if ((await readMode()) === "owner") return <OwnerReportsScreen />;
  return (
    <ForModes modes={["firm"]} titleKey="nav.reports">
      {(companyId) => <ReportsScreen companyId={companyId} />}
    </ForModes>
  );
}
