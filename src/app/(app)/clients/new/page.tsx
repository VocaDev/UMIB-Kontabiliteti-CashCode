import { ForModes } from "@/components/books/shared-url";
import { pageMetadata, serverT } from "@/components/business/i18n";
import { PageHeader } from "@/components/business/parts";
import { NewClientForm } from "@/components/firm/new-client-form";
import { todayInKosovo } from "@/modules/invoices/payment";

export const generateMetadata = () => pageMetadata("clientNew.title");

export default async function NewClientPage() {
  const { t } = await serverT();
  return (
    <ForModes modes={["firm"]} titleKey="clientNew.title" needsClient={false}>
      <PageHeader title={t("clientNew.title")} lede={t("clientNew.lede")} />
      <NewClientForm today={todayInKosovo()} />
    </ForModes>
  );
}
