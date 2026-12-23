import Link from "next/link";
import { ListCell, ListRow, ListTable } from "@/components/ui";
import { getPartners } from "@/modules/partners";
import { partnerKindKey } from "@/modules/partners/schema";
import type { CompanyContext } from "@/modules/tenancy/queries";
import type { T } from "./i18n";
import { PartnerForm } from "./partner-form";
import { LinkButton, PageHeader, Section } from "./parts";

export async function PartnersScreen({ context, editId, partnerId, t }: { context: CompanyContext; editId?: string; partnerId?: string; t: T }) {
  const all = await getPartners(context);
  const partners = partnerId ? all.filter(({ id }) => id === partnerId) : all;
  const canEdit = context.role !== "owner";
  const editing = canEdit ? partners.find(({ id }) => id === editId) : undefined;
  return (
    <>
      <PageHeader title={t("partners.title")} lede={context.company.name}>
        <LinkButton href="/sales">{t("nav.sales")}</LinkButton>
        <LinkButton href="/expenses">{t("nav.expenses")}</LinkButton>
      </PageHeader>
      {canEdit && !partnerId && <Section title={t(editing ? "partners.edit" : "partners.add")}>
        {editId && !editing && <p role="alert" className="mb-3 text-sm text-bad">{t("partners.error.notFound")}</p>}
        <PartnerForm key={`${context.company.id}:${editing?.id ?? "new"}`}
          companyId={context.company.id} partner={editing} />
        {editing && <Link href="/partners" className="mt-3 inline-block text-sm text-link underline">
          {t("partners.add")}
        </Link>}
      </Section>}
      {partnerId && <LinkButton href="/partners">{t("partners.list")}</LinkButton>}
      <Section title={t("partners.list")} count={partners.length}>
        {partners.length ? <ListTable columns={`minmax(0, 1fr) 10rem 9rem${canEdit ? " 9rem" : ""}`}
          heads={[t("partners.name"), t("ledger.account.type"), t("company.nui"), ...(canEdit ? [""] : [])]}>
          {partners.map((partner) => (
            <ListRow key={partner.id}>
              <ListCell kind="main"><Link href={`/sales/${partner.id}`} className="text-link underline">{partner.name}</Link></ListCell>
              <ListCell>{t(partnerKindKey(partner.kind))}</ListCell>
              <ListCell>{partner.nui
                ? <span className="tabular-nums"><span className="lt:sr-only">{t("company.nui")} </span>{partner.nui}</span>
                : <span className="text-ink-3">{t("business.partner.noNui")}</span>}</ListCell>
              {canEdit && <ListCell kind="link"><Link href={`/partners?edit=${partner.id}`}
                className="font-medium text-link underline" aria-label={t("partners.editName", { name: partner.name })}>{t("partners.edit")}</Link></ListCell>}
            </ListRow>
          ))}
        </ListTable> : <p className="text-ink-2">{t("partners.empty")}</p>}
      </Section>
    </>
  );
}
