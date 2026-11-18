import { pageMetadata, serverT } from "@/components/business/i18n";
import { PageHeader } from "@/components/business/parts";
import { DraftForm } from "@/components/ledger/draft-form";
import { postDraftMock, savePlainDraftMock } from "@/components/ledger/mock-actions";
import { mockFormData } from "@/components/ledger/mock-data";
import { DEMO_COMPANY_ID as COMPANY } from "@/lib/demo";

export const generateMetadata = () => pageMetadata("ledger.plain.titleExpense");

// "Shkruaj me dorë" (#118): an expense typed by hand, in plain words.
// TODO(#116): the data and the actions come from src/modules/ledger. TODO(#109): the company from the user.
export default async function NewExpensePage() {
  const { t } = await serverT();
  return (
    <>
      <PageHeader title={t("ledger.plain.titleExpense")} lede={t("ledger.plain.ledeExpense")} />
      <DraftForm layout="plain" mode="expense" data={mockFormData(COMPANY, ["in"])} savePlainDraft={savePlainDraftMock} postDraft={postDraftMock} backHref="/expenses" />
    </>
  );
}
