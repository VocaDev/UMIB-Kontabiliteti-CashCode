import { redirect } from "next/navigation";
import { CompanyPage } from "@/components/business/data-page";
import { pageMetadata } from "@/components/business/i18n";
import { PageHeader } from "@/components/business/parts";
import { DraftForm } from "@/components/ledger/draft-form";
import { postDraft, savePlainDraft } from "@/modules/ledger";
import { getPlainFormData } from "@/modules/ledger/queries";

export const generateMetadata = () => pageMetadata("ledger.plain.titleCash");

// "Para në dorë" (#118): cash in or out of the till, with the same plain form. Only ?kind=cash exists for now.
// Posting is for admins and accountants (post_draft), so the owner role sees no form.
export default async function NewBankEntryPage({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  if ((await searchParams).kind !== "cash") redirect("/business-bank/import");
  return <CompanyPage titleKey="ledger.plain.titleCash" render={async (context, { t }) => (
    <>
      <PageHeader title={t("ledger.plain.titleCash")} lede={t("ledger.plain.ledeCash")} />
      {context.role === "owner"
        ? <p className="text-ink-2">{t("ledger.plain.noRole")}</p>
        : <DraftForm layout="plain" mode="cash" data={await getPlainFormData(context, ["in", "out"])}
            savePlainDraft={savePlainDraft} postDraft={postDraft} backHref="/business-bank" />}
    </>
  )} />;
}
