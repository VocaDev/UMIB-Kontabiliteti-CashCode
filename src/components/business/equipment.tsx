import { Money } from "@/components/ui";
import { formatMoney, sumCents, toCents } from "@/lib/money";
import { getAssetAccounts, getDepreciationMonth, getUnlistedEquipment, type AssetAccount, type AssetErrorCode, type AssetMonth, type DepreciationMonth } from "@/modules/assets";
import { PeriodPage } from "./data-page";
import { AddAsset, DisposeAsset, EditAsset, PostDepreciation } from "./equipment-forms";
import { formatDate, monthName, type T } from "./i18n";
import { Note, PageHeader, Section } from "./parts";

// "Pajisjet" (#216), design/index.html V.bassets: the company's assets with the month's depreciation, what is
// left of each, and the entry the month makes. The amounts come from depreciation_preview, so the screen shows
// what post_depreciation would post (or what it posted). The admin and the accountant register and change assets
// and post the month; the owner sees the page.

/** "2026-11" → "nëntor 2026". */
const yearMonth = (t: T, value: string) => monthName(t, { year: Number(value.slice(0, 4)), month: Number(value.slice(5, 7)) });

/** "Shitur më 31.12.2026 për 1 100,00 €, fitim 140,00 €": an asset that left the company this month (#233). */
function disposalText(t: T, { date, proceeds, result }: NonNullable<AssetMonth["disposal"]>) {
  const cents = toCents(result);
  const key = cents > BigInt(0) ? "gain" : cents < BigInt(0) ? "loss" : "even";
  const what = t(`assets.gone.${key}`, { amount: formatMoney(cents < BigInt(0) ? -cents : cents) });
  return toCents(proceeds) === BigInt(0) ? t("assets.gone.scrapped", { date: formatDate(date), what })
    : t("assets.gone.sold", { date: formatDate(date), price: formatMoney(proceeds), what });
}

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
    <div className="overflow-hidden rounded-(--r-lg) border border-rule-2"><table className="w-full table-fixed text-sm [&_thead]:bg-head [&_thead_th]:py-1.5 [&_tr>*:first-child]:pl-4 [&_tr>*:last-child]:pr-4">
      <caption className="sr-only">{t("assets.books")}</caption>
      <thead><tr className="text-[13px] text-ink-2">
        <th scope="col" className="w-1/2 text-left font-medium">{t("books.account")}</th>
        <th scope="col" className="text-right font-medium">{t("books.debit")}</th>
        <th scope="col" className="text-right font-medium">{t("books.credit")}</th>
      </tr></thead>
      <tbody>{lines.map(({ account, amount, debit }, i) => (
        <tr key={i} className="border-t border-rule align-middle">
          <td className="py-1 pr-2 wrap-anywhere">{account ? `${account.code} ${lang === "sq" ? account.nameSq : account.nameEn}` : "–"}</td>
          <td className="py-1 text-right"><Money value={debit ? amount : null} /></td>
          <td className="py-1 text-right"><Money value={debit ? null : amount} /></td>
        </tr>
      ))}</tbody>
    </table></div>
  );
}

export function EquipmentScreen() {
  return <PeriodPage titleKey="nav.equipment" render={async (context, { t, lang }) => {
    const { db, company, period, role } = context;
    const [month, accounts, unlisted] = await Promise.all([getDepreciationMonth(db, period.id), getAssetAccounts(db, company.id),
      getUnlistedEquipment(db, company.id, period)]);
    if (!month) return <><PageHeader title={t("nav.equipment")} /><p role="alert" className="text-bad">{t("data.error")}</p></>;

    const label = monthName(t, period);
    const total = toCents(month.total);
    // On a phone: the name, this month and what is left. The rest is under the name.
    const hide = (i: number) => (i < 4 ? "max-sm:hidden" : "");
    const cell = (i: number) => `py-2 pl-3 text-right tabular-nums ${hide(i)}`;
    const canWrite = role !== "owner";
    const yyyymm = `${period.year}-${String(period.month).padStart(2, "0")}`;
    // An asset that left this month keeps its row for the depreciation it had; it isn't in the cost or in what is left.
    const held = month.assets.filter((a) => !a.disposal);
    return (
      <>
        <PageHeader title={t("nav.equipment")} lede={t("assets.lede")}>
          {canWrite && <AddAsset companyId={company.id} accounts={accounts} firstDay={`${yyyymm}-01`} />}
          {month.runId === null && <PostDepreciation periodId={period.id} month={label} total={formatMoney(month.total)}
            count={month.assets.filter((a) => toCents(a.thisMonth) > BigInt(0)).length} blocked={blockedBy(month, role)} />}
        </PageHeader>
        {unlisted && <Note tone="warn">{t("assets.unlisted", { amount: formatMoney(unlisted) })}</Note>}
        {month.runId !== null && <Note>{t("assets.posted", { month: label })}</Note>}
        {month.runId === null && month.status === "sealed" && <Note tone="warn">{t("data.periodSealed", { month: label })}</Note>}
        {month.runId === null && month.assets.length > 0 && total === BigInt(0) && <Note>{t("assets.nothing", { month: label })}</Note>}

        <Section title={t("assets.title", { month: label })} count={month.assets.length}>
          {month.assets.length === 0 ? <p className="text-sm text-ink-2">{t("assets.none", { month: label })}</p> : (
            <div className="overflow-x-auto rounded-(--r-lg) border border-rule-2">
              <table className="w-full text-sm [&_thead]:bg-head [&_thead_th]:py-1.5 [&_tr>*:first-child]:pl-4 [&_tr>*:last-child]:pr-4 sm:min-w-[44rem]">
                <caption className="sr-only">{t("assets.title", { month: label })}</caption>
                <thead><tr className="text-[13px] text-ink-2">
                  <th scope="col" className="text-left font-medium">{t("assets.col.name")}</th>
                  {(["bought", "cost", "years", "monthly", "thisMonth", "left"] as const).map((c, i) =>
                    <th key={c} scope="col" className={`pl-3 text-right font-medium ${hide(i)}`}>{t(`assets.col.${c}`)}</th>)}
                  {canWrite && <th scope="col"><span className="sr-only">{t("assets.col.actions")}</span></th>}
                </tr></thead>
                <tbody>{month.assets.map((a) => (
                  <tr key={a.assetId} className="border-t border-rule align-middle">
                    <td className="py-2 pr-2 wrap-anywhere">{a.name}
                      <span className="block text-[13px] text-ink-3">{a.disposal ? disposalText(t, a.disposal)
                        : t("assets.span", { first: yearMonth(t, a.firstMonth), last: yearMonth(t, a.lastMonth) })}</span></td>
                    <td className={cell(0)}>{formatDate(a.purchaseDate)}</td>
                    <td className={cell(1)}><Money value={a.disposal ? null : toCents(a.cost)} /></td>
                    <td className={cell(2)}>{a.years}</td>
                    <td className={cell(3)}><Money value={a.disposal ? null : toCents(a.monthly)} /></td>
                    <td className={cell(4)}><Money value={toCents(a.thisMonth)} /></td>
                    <td className={cell(5)}><Money value={a.disposal ? null : toCents(a.left)} /></td>
                    {canWrite && <td className="py-1 pl-2"><div className="flex flex-wrap justify-end gap-1">
                      {!a.disposedOn && <EditAsset asset={a} accounts={accounts} />}
                      {!a.disposedOn && month.status === "open" && a.purchaseDate.slice(0, 7) <= yyyymm
                        && <DisposeAsset asset={a} accounts={accounts} month={yyyymm}
                          vatRegistered={company.vat_registered} />}
                    </div></td>}
                  </tr>
                ))}</tbody>
                <tfoot><tr className="border-t border-rule-2 font-medium">
                  <th scope="row" className="py-2 text-left">{t("business.total")}</th>
                  <td className={cell(0)} />
                  <td className={cell(1)}><Money value={sumCents(held.map((a) => a.cost))} /></td>
                  <td className={cell(2)} />
                  <td className={cell(3)} />
                  <td className={cell(4)}><Money value={total} /></td>
                  <td className={cell(5)}><Money value={sumCents(held.map((a) => a.left))} /></td>
                  {canWrite && <td />}
                </tr></tfoot>
              </table>
            </div>
          )}
        </Section>

        {total > BigInt(0) && <Section title={t("assets.books")}>
          <div className="max-w-xl"><BookLines month={month} accounts={accounts} t={t} lang={lang} /></div>
        </Section>}

        <p className="mt-(--gap-section) text-sm text-ink-3">{t("assets.method")}</p>
      </>
    );
  }} />;
}
