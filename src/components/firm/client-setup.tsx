// "Klient i ri", the steps of the open client (#234): the data, the chart from the template, the opening
// balances. Nothing is stored for the steps: each one is read from the books, so the page can be left and
// opened again later and shows where the client stands.
import Link from "next/link";
import { serverT } from "@/components/business/i18n";
import { List, Note, PageHeader, Row } from "@/components/business/parts";
import { StatusTag } from "@/components/ui";
import { getActiveOpening } from "@/modules/ledger/opening-queries";
import { resolveCompany } from "@/modules/tenancy/queries";

export async function ClientSetup() {
  const { t } = await serverT();
  const context = await resolveCompany().catch(() => null);
  if (context?.status !== "ready" || context.role === "owner") {
    return <><PageHeader title={t("clientSetup.title")} /><Note tone="warn">{t("clientSetup.none")}</Note></>;
  }
  const { db, company } = context;
  const [chart, opening] = await Promise.all([
    db.from("accounts").select("id", { count: "exact", head: true }).eq("company_id", company.id),
    getActiveOpening(db, company.id).catch(() => null),
  ]);
  const step = (done: boolean) => <StatusTag tone={done ? "ok" : "warn"}>{t(done ? "clientSetup.done" : "clientSetup.todo")}</StatusTag>;
  return (
    <>
      <PageHeader title={t("clientSetup.title", { company: company.name })} lede={t("clientSetup.lede")} />
      <List>
        <Row aside={step(true)}>
          <span className="block font-medium">{t("clientSetup.data")}</span>
          <span className="block text-sm text-ink-2">
            {company.nui ?? ""} · {t(company.vat_registered ? "clientSetup.vat.yes" : "clientSetup.vat.no")}
          </span>
        </Row>
        <Row aside={step((chart.count ?? 0) > 0)}>
          <span className="block font-medium">{t("clientSetup.chart")}</span>
          <span className="block text-sm text-ink-2">
            {t("clientSetup.chartCount", { count: chart.count ?? 0 })}{" "}
            <Link href="/chart-of-accounts" className="underline">{t("clientSetup.view")}</Link>
          </span>
        </Row>
        <Row aside={step(Boolean(opening))}>
          <span className="block font-medium">{t("clientSetup.opening")}</span>
          <span className="block text-sm text-ink-2">
            <Link href="/opening-balances" className="underline">
              {t(opening ? "clientSetup.openingSee" : "clientSetup.openingDo")}
            </Link>
          </span>
        </Row>
      </List>
    </>
  );
}
