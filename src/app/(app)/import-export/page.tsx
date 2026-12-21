import { PeriodPage } from "@/components/business/data-page";
import { pageMetadata, serverT } from "@/components/business/i18n";
import { Note, PageHeader } from "@/components/business/parts";
import { readMode } from "@/components/shell/server";
import { ImportExportScreen } from "@/components/io/import-export";

export const generateMetadata = () => pageMetadata("nav.importExport");

export default async function ImportExportPage({ searchParams }: PageProps<"/import-export">) {
  const [mode, { pdf, backup }] = await Promise.all([readMode(), searchParams]);
  if (mode !== "business" && mode !== "firm") {
    const { t } = await serverT();
    return <><PageHeader title={t("nav.importExport")} /><Note>{t("io.hub.companyUnavailable")}</Note></>;
  }
  return <PeriodPage titleKey="nav.importExport" render={(context, i18n) =>
    <ImportExportScreen context={context} {...i18n} pdf={typeof pdf === "string" ? pdf : undefined}
      backup={typeof backup === "string" ? backup : undefined} />} />;
}
