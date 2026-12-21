// Banka of the own business (#179). Its import and its cash form serve the accountant's open client too (#237),
// with the page to go back to as a prop.
import { DraftForm } from "@/components/ledger/draft-form";
import { Button } from "@/components/ui";
import { getBankView } from "@/modules/bank";
import { postDraft, savePlainDraft } from "@/modules/ledger";
import { getPlainFormData } from "@/modules/ledger/queries";
import { BankMatchingView } from "./bank-matching";
import { CompanyPage, PeriodPage } from "./data-page";
import type { T } from "./i18n";
import { LinkButton, PageHeader } from "./parts";

/** "Para në dorë" and "Importo ekstraktin", below the bank page at `base`. The owner reads only. */
export function BankButtons({ base, isOwner, t }: { base: "/business-bank" | "/bank"; isOwner: boolean; t: T }) {
  return (
    <>
      <LinkButton href={`${base}/new?kind=cash`}>{t("business.bank.cash")}</LinkButton>
      {isOwner ? <Button disabledReason={t("io.blocked.role")}>{t("business.bank.import")}</Button>
        : <LinkButton href={`${base}/import`} variant="primary">{t("business.bank.import")}</LinkButton>}
    </>
  );
}

export function BankScreen() {
  return <PeriodPage titleKey="nav.businessBank" render={async (context, { t, lang }) => {
    const { matching, targets, canAsk } = await getBankView(context, lang);
    return (
      <>
        <PageHeader title={t("nav.businessBank")} lede={t("business.bank.lede")}>
          <BankButtons base="/business-bank" isOwner={context.role === "owner"} t={t} />
        </PageHeader>
        <BankMatchingView matching={matching} targets={targets} companyId={context.company.id} canMatch={context.role !== "owner"} canAsk={canAsk} t={t} />
      </>
    );
  }} />;
}

/**
 * "Para në dorë" (#118): cash in or out of the till, with the plain form. Posting is for admins and accountants
 * (post_draft), so the owner role sees no form.
 */
export function CashEntryScreen({ backHref }: { backHref: "/business-bank" | "/bank" }) {
  return <CompanyPage titleKey="ledger.plain.titleCash" render={async (context, { t }) => (
    <>
      <PageHeader title={t("ledger.plain.titleCash")} lede={t("ledger.plain.ledeCash")} />
      {context.role === "owner"
        ? <p className="text-ink-2">{t("ledger.plain.noRole")}</p>
        : <DraftForm layout="plain" mode="cash" data={await getPlainFormData(context, ["in", "out"])}
            savePlainDraft={savePlainDraft} postDraft={postDraft} backHref={backHref} />}
    </>
  )} />;
}
