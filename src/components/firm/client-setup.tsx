// "Klient i ri", the steps of the open client (#234): the data, the chart from the template, the opening
// balances, and the invitation of its CEO. Nothing is stored for the steps: each one is read from the books, so the page can be left and
// opened again later and shows where the client stands.
import Link from "next/link";
import { serverT } from "@/components/business/i18n";
import { List, Note, PageHeader, Row } from "@/components/business/parts";
import { InviteForm } from "@/components/people/invite-form";
import { PeopleList } from "@/components/people/people-list";
import { StatusTag } from "@/components/ui";
import { getActiveOpening } from "@/modules/ledger/opening-queries";
import { listInvitations, listMembers } from "@/modules/tenancy/people";
import { resolveCompany } from "@/modules/tenancy/queries";

type Db = Parameters<typeof listMembers>[0];

/** The last step: done when the company has an owner, waiting while an invitation for one is open. */
async function ceoStep(db: Db, companyId: string): Promise<"done" | "waiting" | "todo"> {
  const [members, invitations] = await Promise.all([listMembers(db, companyId), listInvitations(db, companyId)]);
  if (members.some((member) => member.role === "owner")) return "done";
  return invitations.some((row) => row.role === "owner" && row.status === "open") ? "waiting" : "todo";
}

export async function ClientSetup() {
  const { t } = await serverT();
  const context = await resolveCompany().catch(() => null);
  if (context?.status !== "ready" || context.role === "owner") {
    return <><PageHeader title={t("clientSetup.emptyTitle")} /><Note tone="warn">{t("clientSetup.none")}</Note></>;
  }
  const { db, company } = context;
  const [chart, opening, ceo] = await Promise.all([
    db.from("accounts").select("id", { count: "exact", head: true }).eq("company_id", company.id),
    getActiveOpening(db, company.id).catch(() => null),
    ceoStep(db, company.id).catch(() => "todo" as const),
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
        <Row aside={ceo === "waiting" ? <StatusTag tone="info">{t("clientSetup.waiting")}</StatusTag> : step(ceo === "done")}>
          <span className="block font-medium">{t("clientSetup.ceo")}</span>
          <span className="block text-sm text-ink-2">{t("clientSetup.ceoText")}</span>
        </Row>
      </List>
      <div className="mt-6"><InviteForm companyId={company.id} roles={["owner"]} /></div>
      <PeopleList db={db} companyId={company.id} canInvite />
    </>
  );
}
