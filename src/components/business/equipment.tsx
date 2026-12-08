import { Money } from "@/components/ui";
import { formatMoney, sumCents, toCents } from "@/lib/money";
import { getAssetAccounts, getDepreciationMonth, type AssetAccount, type AssetErrorCode, type DepreciationMonth } from "@/modules/assets";
import { PeriodPage } from "./data-page";
import { AddAsset, EditAsset, PostDepreciation } from "./equipment-forms";
import { formatDate, monthName, type T } from "./i18n";
import { Note, PageHeader, Section } from "./parts";

// "Pajisjet" (#216), design/index.html V.bassets: the company's assets with the month's depreciation, what is
// left of each, and the entry the month makes. The amounts come from depreciation_preview, so the screen shows
// what post_depreciation would post (or what it posted). The admin and the accountant register and change assets
// and post the month; the owner sees the page.

/** "2026-11" → "nëntor 2026". */
const yearMonth = (t: T, value: string) => monthName(t, { year: Number(value.slice(0, 4)), month: Number(value.slice(5, 7)) });

/** Why the month can't be posted, or null. The database checks all of it again. */
const blockedBy = (month: DepreciationMonth, role: string): AssetErrorCode | null =>
  role === "owner" ? "notAllowed" : month.status === "sealed" ? "sealed" : toCents(month.total) === BigInt(0) ? "nothingToPost" : null;

/** The month's entry: each expense account in debit, each accumulated-depreciation account in credit. */
function BookLines({ month, accounts, t, lang }: { month: DepreciationMonth; accounts: AssetAccount[]; t: T; lang: string }) {
  const byId = new Map(accounts.map((a) => [a.id, a]));
  const side = (key: "expenseAccountId" | "accumulatedAccountId") => {
    const sums = new Map<string, string[]>();
    for (const a of month.assets) if (toCents(a.thisMonth) > BigInt(0)) sums.set(a[key], [...(sums.get(a[key]) ?? []), a.thisMonth]);
    return [...sums].map(([id, amounts]) => ({ account: byId.get(id), amount: sumCents(amounts) }))
      .sort((x, y) => (x.account?.code ?? "").localeCompare(y.account?.code ?? ""));
  };
  const lines = [...side("expenseAccountId").map((l) => ({ ...l, debit: true })), ...side("accumulatedAccountId").map((l) => ({ ...l, debit: false }))];
  return (
    <table className="w-full table-fixed text-sm">
      <caption className="sr-only">{t("assets.books")}</caption>
      <thead><tr className="text-xs text-ink-2">
        <th scope="col" className="w-1/2 pb-1 text-left font-medium">{t("books.account")}</th>
        <th scope="col" className="pb-1 text-right font-medium">{t("books.debit")}</th>
        <th scope="col" className="pb-1 text-right font-medium">{t("books.credit")}</th>
      </tr></thead>
      <tbody>{lines.map(({ account, amount, debit }, i) => (
        <tr key={i} className="border-t border-rule align-top">
          <td className="py-1 pr-2 wrap-anywhere">{account ? `${account.code} ${lang === "sq" ? account.nameSq : account.nameEn}` : "–"}</td>
          <td className="py-1 text-right"><Money value={debit ? amount : null} /></td>
          <td className="py-1 text-right"><Money value={debit ? null : amount} /></td>
        </tr>
      ))}</tbody>
    </table>
  );
}

export function EquipmentScreen() {
  return <PeriodPage titleKey="nav.equipment" render={async (context, { t, lang }) => {
    const { db, company, period, role } = context;
    const [month, accounts] = await Promise.all([getDepreciationMonth(db, period.id), getAssetAccounts(db, company.id)]);
    if (!month) return <><PageHeader title={t("nav.equipment")} /><p role="alert" className="text-bad">{t("data.error")}</p></>;

    const label = monthName(t, period);
    const total = toCents(month.total);
    // On a phone: the name, this month and what is left. The rest is under the name.
    const hide = (i: number) => (i < 4 ? "max-sm:hidden" : "");
    const cell = (i: number) => `py-2 pl-3 text-right tabular-nums ${hide(i)}`;
    const canWrite = role !== "owner";
    return (
      <>
        <PageHeader title={t("nav.equipment")} lede={t("assets.lede")}>
          {canWrite && <AddAsset companyId={company.id} accounts={accounts} firstDay={`${period.year}-${String(period.month).padStart(2, "0")}-01`} />}
          {month.runId === null && <PostDepreciation periodId={period.id} month={label} total={formatMoney(month.total)}
            count={month.assets.filter((a) => toCents(a.thisMonth) > BigInt(0)).length} blocked={blockedBy(month, role)} />}
        </PageHeader>
        {month.runId !== null && <Note>{t("assets.posted", { month: label })}</Note>}
        {month.runId === null && month.status === "sealed" && <Note tone="warn">{t("data.periodSealed", { month: label })}</Note>}
        {month.runId === null && month.assets.length > 0 && total === BigInt(0) && <Note>{t("assets.nothing", { month: label })}</Note>}

        <Section title={t("assets.title", { month: label })} count={month.assets.length}>
          {month.assets.length === 0 ? <p className="text-ink-2">{t("assets.none")}</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm sm:min-w-[44rem]">
                <caption className="sr-only">{t("assets.title", { month: label })}</caption>
                <thead><tr className="text-xs text-ink-2">
                  <th scope="col" className="pb-1 text-left font-medium">{t("assets.col.name")}</th>
                  {(["bought", "cost", "years", "monthly", "thisMonth", "left"] as const).map((c, i) =>
                    <th key={c} scope="col" className={`pb-1 pl-3 text-right font-medium ${hide(i)}`}>{t(`assets.col.${c}`)}</th>)}
                  {canWrite && <th scope="col"><span className="sr-only">{t("assets.col.actions")}</span></th>}
                </tr></thead>
                <tbody>{month.assets.map((a) => (
                  <tr key={a.assetId} className="border-t border-rule align-top">
                    <td className="py-2 pr-2 wrap-anywhere">{a.name}
                      <span className="block text-xs text-ink-3">
                        {t("assets.span", { first: yearMonth(t, a.firstMonth), last: yearMonth(t, a.lastMonth) })}</span></td>
                    <td className={cell(0)}>{formatDate(a.purchaseDate)}</td>
                    <td className={cell(1)}><Money value={toCents(a.cost)} /></td>
                    <td className={cell(2)}>{a.years}</td>
                    <td className={cell(3)}><Money value={toCents(a.monthly)} /></td>
                    <td className={cell(4)}><Money value={toCents(a.thisMonth)} /></td>
                    <td className={cell(5)}><Money value={toCents(a.left)} /></td>
                    {canWrite && <td className="py-1 pl-2 text-right"><EditAsset asset={a} accounts={accounts} /></td>}
                  </tr>
                ))}</tbody>
                <tfoot><tr className="border-t border-rule-2 font-medium">
                  <th scope="row" className="py-2 text-left">{t("business.total")}</th>
                  <td className={cell(0)} />
                  <td className={cell(1)}><Money value={sumCents(month.assets.map((a) => a.cost))} /></td>
                  <td className={cell(2)} />
                  <td className={cell(3)} />
                  <td className={cell(4)}><Money value={total} /></td>
                  <td className={cell(5)}><Money value={sumCents(month.assets.map((a) => a.left))} /></td>
                  {canWrite && <td />}
                </tr></tfoot>
              </table>
            </div>
          )}
        </Section>

        {total > BigInt(0) && <Section title={t("assets.books")}>
          <div className="max-w-xl"><BookLines month={month} accounts={accounts} t={t} lang={lang} /></div>
        </Section>}

        <p className="mt-8 text-sm text-ink-3">{t("assets.method")}</p>
      </>
    );
  }} />;
}
