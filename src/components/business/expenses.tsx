// Shpenzimet: where the money went, by category, and what the owner still has to pay.
import { DEMO_COMPANY_ID as COMPANY, DEMO_PERIOD as PERIOD, getExpensesByCategory, getPayables, getProfitAndLoss, getVatDue } from "@/lib/demo";
import { monthName, serverT } from "./i18n";
import { ToPay } from "./open-amounts";
import { AccountLines, Disclosure, Eur, LinkButton, List, PageHeader, Row, Section } from "./parts";

const CATEGORY = {
  rent: "business.category.rent",
  electricity: "business.category.electricity",
  suppliers: "business.category.suppliers",
  salaries: "business.category.salaries",
  other: "business.category.other",
} as const;

export async function ExpensesScreen() {
  const { lang, t } = await serverT();
  const [categories, pl, owe, vat] = await Promise.all([
    getExpensesByCategory(COMPANY, PERIOD),
    getProfitAndLoss(COMPANY, PERIOD),
    getPayables(COMPANY, PERIOD),
    getVatDue(COMPANY, PERIOD),
  ]);

  return (
    <>
      <PageHeader title={t("nav.expenses")} lede={t("business.expenses.lede", { month: monthName(t, PERIOD) })}>
        <LinkButton href="/business-documents">{t("business.expenses.add")}</LinkButton>
        <LinkButton href="/expenses/new">{t("business.expenses.manual")}</LinkButton>
      </PageHeader>

      <div className="grid gap-x-8 lg:grid-cols-2">
        <Section title={t("business.expenses.byCategory")}>
          <List>
            {categories.map((c) => (
              <Row key={c.key} aside={<Eur value={c.total} />}>
                <span className="block font-medium">{t(CATEGORY[c.key])}</span>
                {c.lines.length > 0 && (
                  <Disclosure label={t("business.explain")}>
                    <AccountLines lines={c.lines} lang={lang} />
                  </Disclosure>
                )}
              </Row>
            ))}
            <Row aside={<Eur value={pl.expenses.total} className="font-semibold" />}>
              <span className="font-semibold">{t("business.total")}</span>
            </Row>
          </List>
        </Section>
        <Section title={t("business.expenses.toPay")}>
          <ToPay owe={owe} vat={vat} period={PERIOD} t={t} />
        </Section>
      </div>
    </>
  );
}
