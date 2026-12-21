// Regjistrim i ri (#226): the page around the form, for the open company (the own business, or the open
// client in freelance mode). The accounts and the months come from the database, read through row security.
import { PeriodPage } from "@/components/business/data-page";
import { LinkButton, Note, PageHeader } from "@/components/business/parts";
import { toCents } from "@/lib/money";
import { readRows } from "@/lib/supabase/read";
import { postDraft, rejectDraft, saveDraft } from "@/modules/ledger";
import { getPostingAccounts, kosovoToday } from "@/modules/ledger/queries";
import { periodKey } from "@/modules/periods/calendar";
import type { PeriodContext } from "@/modules/periods/queries";
import { getVatReturn } from "@/modules/vat/queries";
import { monthName, type T } from "@/components/business/i18n";
import { EntryForm, type EntryFormPartner, type EntryFormStart } from "./entry-form";
import { PAYMENT, type EntryVat } from "./entry-lines";

/** The codes a journal line on a VAT account may have. Imports and services from abroad have their own page (Raste të veçanta). */
const VAT_CODES = { output: ["out_18", "out_8"], input: ["in_18", "in_8", "in_invest_18", "in_invest_8"] };

/** The VAT accounts, their codes and the partners the VAT books need (#385). */
async function getVatForm(context: PeriodContext, lang: string): Promise<EntryVat & { partners: EntryFormPartner[] }> {
  const { db, company } = context;
  const [posting, codes, partners] = await Promise.all([
    getPostingAccounts(context),
    db.from("vat_codes").select("id,code,label_sq,label_en").in("code", [...VAT_CODES.output, ...VAT_CODES.input]),
    readRows<EntryFormPartner>((from, to) => db.from("partners").select("id,name,kind").eq("company_id", company.id)
      .order("name").order("id").range(from, to)),
  ]);
  if (codes.error) throw codes.error;
  const rows = codes.data as { id: string; code: string; label_sq: string; label_en: string }[];
  return {
    input: posting.get("vat_input") ?? null, output: posting.get("vat_output") ?? null, partners,
    codes: (["output", "input"] as const).flatMap((side) => VAT_CODES[side].flatMap((code) => {
      const row = rows.find((r) => r.code === code);
      return row ? [{ id: row.id, side, label: lang === "en" ? row.label_en : row.label_sq }] : [];
    })),
  };
}

/** "Pagesë TVSH-je": 4720 in debit against the bank, with what the open month's declared return leaves to pay. */
async function getVatPayment(context: PeriodContext, output: string, t: T): Promise<EntryFormStart> {
  const [posting, declared] = await Promise.all([getPostingAccounts(context), getVatReturn(context)]);
  const amount = declared?.filed && toCents(declared.toPay) > BigInt(0) ? declared.toPay : null;
  return {
    description: t("ledger.new.vatPaymentText", { month: monthName(t, context.period) }),
    lines: [
      { account: output, debit: amount, credit: null, vat: PAYMENT },
      { account: posting.get("bank") ?? "", debit: null, credit: amount },
    ],
  };
}

export function NewEntryScreen({ vatPayment = false }: { vatPayment?: boolean } = {}) {
  return <PeriodPage titleKey="books.journal.new" render={async (context, { lang, t }) => {
    const { db, company, periods, role } = context;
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
    const vat = company.vat_registered ? await getVatForm(context, lang) : null;
    const initial = vatPayment && vat?.output ? await getVatPayment(context, vat.output, t) : undefined;
    return <>
      <PageHeader title={t(initial ? "ledger.new.vatPayment" : "books.journal.new")} lede={t(initial ? "ledger.new.vatPaymentLede" : "ledger.new.lede")}>
        {vat && (initial
          ? <LinkButton href="/journal/new">{t("books.journal.new")}</LinkButton>
          : <LinkButton href="/journal/new?vat=payment">{t("ledger.new.vatPayment")}</LinkButton>)}
      </PageHeader>
      <EntryForm
        key={initial ? "vat" : "entry"}
        vat={vat}
        partners={vat?.partners}
        initial={initial}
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
