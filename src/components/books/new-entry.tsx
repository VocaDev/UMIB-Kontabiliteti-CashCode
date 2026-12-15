// Regjistrim i ri (#226): the page around the form, for the open company (the own business, or the open
// client in freelance mode). The accounts and the months come from the database, read through row security.
import { PeriodPage } from "@/components/business/data-page";
import { LinkButton, Note, PageHeader } from "@/components/business/parts";
import { readRows } from "@/lib/supabase/read";
import { postDraft, rejectDraft, saveDraft } from "@/modules/ledger";
import { kosovoToday } from "@/modules/ledger/queries";
import { periodKey } from "@/modules/periods/calendar";
import { EntryForm } from "./entry-form";

export function NewEntryScreen() {
  return <PeriodPage titleKey="books.journal.new" render={async ({ db, company, periods, role }, { lang, t }) => {
    // post_draft lets only an admin or an accountant post; the owner reads the books.
    if (role === "owner") {
      return <>
        <PageHeader title={t("books.journal.new")} />
        <Note>{t("ledger.new.ownerNote")}</Note>
        <p className="mt-3"><LinkButton href="/journal">{t("ledger.form.cancel")}</LinkButton></p>
      </>;
    }
    const accounts = await readRows<{ id: string; code: string; name_sq: string; name_en: string | null }>((from, to) =>
      db.from("accounts").select("id,code,name_sq,name_en").eq("company_id", company.id)
        .eq("is_postable", true).eq("is_active", true).order("code").range(from, to));
    return <>
      <PageHeader title={t("books.journal.new")} lede={t("ledger.new.lede")} />
      <EntryForm
        companyId={company.id}
        accounts={accounts.map((a) => ({ id: a.id, label: `${a.code} ${(lang === "en" && a.name_en) || a.name_sq}` }))}
        today={kosovoToday()}
        openMonths={periods.filter((p) => p.status === "open").map(periodKey)}
        sealedMonths={periods.filter((p) => p.status === "sealed").map(periodKey)}
        actions={{ saveDraft, postDraft, rejectDraft }}
      />
    </>;
  }} />;
}
