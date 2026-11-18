// Regjistrim i ri: the page around the form. The accounts and the months come from the database.
import { randomUUID } from "node:crypto";
import { serverT } from "@/components/business/i18n";
import { LinkButton, Note, PageHeader } from "@/components/business/parts";
import { getAccounts, getPeriods, today } from "@/modules/ledger";
import { EntryForm } from "./entry-form";

export async function NewEntryScreen({ real }: { real?: string }) {
  const { lang, t } = await serverT();
  if (!real) {
    return (
      <>
        <PageHeader title={t("ledger.new.title")} />
        <Note>{t("ledger.new.noBooks")}</Note>
        <p className="mt-3 text-sm">
          <LinkButton href="/journal">{t("ledger.form.cancel")}</LinkButton>
        </p>
      </>
    );
  }
  const [accounts, periods] = await Promise.all([getAccounts(real), getPeriods(real)]);
  const postable = accounts.filter((a) => a.postable && a.active).map((a) => ({ id: a.id, label: `${a.code} ${lang === "sq" ? a.nameSq : a.nameEn}` }));
  return (
    <>
      <PageHeader title={t("ledger.new.title")} lede={t("ledger.new.lede")} />
      <EntryForm
        companyId={real}
        sourceId={randomUUID()}
        accounts={postable}
        today={today()}
        openMonths={periods.filter((p) => p.status === "open").map((p) => p.month)}
        sealedMonths={periods.filter((p) => p.status === "sealed").map((p) => p.month)}
      />
    </>
  );
}
