import { notFound } from "next/navigation";
import { pageMetadata, serverT } from "@/components/business/i18n";
import { PageHeader } from "@/components/business/parts";
import { DraftForm } from "@/components/ledger/draft-form";
import { postDraftMock, savePlainDraftMock } from "@/components/ledger/mock-actions";
import { mockFormData } from "@/components/ledger/mock-data";
import { DEMO_COMPANY_ID as COMPANY } from "@/lib/demo";

export const generateMetadata = () => pageMetadata("ledger.plain.titleCash");

// "Para në dorë" (#118): cash in or out of the till, with the same plain form.
// Only ?kind=cash exists for now. TODO: savePlainDraft and postDraft from @/modules/ledger once save_draft is in the database (#149), and the user's company (#109).
export default async function NewBankEntryPage({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  if ((await searchParams).kind !== "cash") notFound();
  const { t } = await serverT();
  return (
    <>
      <PageHeader title={t("ledger.plain.titleCash")} lede={t("ledger.plain.ledeCash")} />
      <DraftForm layout="plain" mode="cash" data={mockFormData(COMPANY)} savePlainDraft={savePlainDraftMock} postDraft={postDraftMock} backHref="/business-bank" />
    </>
  );
}
