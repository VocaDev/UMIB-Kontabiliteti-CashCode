// The goods for resale of the month (#392), on Muaji and on Periudhat: what there was to sell, what is left, and so the
// cost of what was sold. Only a company with goods in its books sees it.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { StatusTag } from "../ui";
import { fromCents } from "../../lib/money";
import { getStockMonth, needsCount, type StockMonth } from "../../modules/ledger/stock-queries";
import type { PeriodContext } from "../../modules/periods/queries";
import { formatDate, type T } from "./i18n";
import { Eur, List, Note, Row, Section } from "./parts";
import { StockCountForm } from "./stock-count-form";

export async function StockCount({ context, t }: { context: PeriodContext; t: T }) {
  const { period, role } = context;
  const stock = await getStockMonth(context);
  return <StockSection key={period.id} stock={stock} periodId={period.id} canCount={role !== "owner" && period.status === "open"} t={t} />;
}

export function StockSection({ stock, periodId, canCount, t }: { stock: StockMonth | null; periodId: string; canCount: boolean; t: T }) {
  const zero = BigInt(0);
  if (!stock || (stock.book <= zero && !stock.count)) return null;
  const { book, sales, count, leftNow, laterCounted } = stock;
  const [tone, tag] = count ? ["ok", "stock.tag.counted"] as const : needsCount(stock) ? ["warn", "stock.tag.missing"] as const : ["neutral", "stock.tag.noSales"] as const;
  return (
    <Section title={t("stock.title")}>
      <p className="mb-3 text-sm text-ink-2">{t("stock.help")}</p>
      <List>
        <Row aside={<Eur value={book} />}>{t("stock.book")}</Row>
        {count && <Row aside={<Eur value={count.left} />}>{t("stock.left", { date: formatDate(stock.lastDay) })}</Row>}
        {count && <Row aside={<Eur value={count.sold} className="font-semibold" />}><span className="font-semibold">{t("stock.sold")}</span></Row>}
        {count && sales > zero && <Row aside={<Eur value={sales - count.sold} />}>{t("stock.margin")}</Row>}
        <Row aside={<StatusTag tone={tone}>{t(tag)}</StatusTag>}>
          {t(count ? (count.sold > zero ? "stock.state.counted" : "stock.state.same") : needsCount(stock) ? "stock.state.missing" : "stock.state.noSales")}
          {canCount && !laterCounted && (!count || count.sold === zero) &&
            <StockCountForm key={String(book)} periodId={periodId} book={fromCents(book)} date={formatDate(stock.lastDay)} />}
          {canCount && laterCounted && !count && <span className="mt-1 block text-sm text-ink-2">{t("ledger.error.KX034")}</span>}
        </Row>
      </List>
      {count && leftNow !== count.left && <Note>{t("stock.changed")}</Note>}
    </Section>
  );
}
