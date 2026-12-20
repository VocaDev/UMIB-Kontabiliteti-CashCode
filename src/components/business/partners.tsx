import Link from "next/link";
import { getPartners } from "@/modules/partners";
import { partnerKindKey } from "@/modules/partners/schema";
import type { CompanyContext } from "@/modules/tenancy/queries";
import type { T } from "./i18n";
import { PartnerForm } from "./partner-form";
import { LinkButton, List, PageHeader, Row, Section } from "./parts";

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
        {partners.length ? <List>
          {partners.map((partner) => (
            <Row key={partner.id}>
              <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                <div className="min-w-0 flex-1 basis-32">
                  <Link href={`/sales/${partner.id}`} className="font-medium text-link underline wrap-anywhere">{partner.name}</Link>
                  <p className="text-sm text-ink-2">
                    {t(partnerKindKey(partner.kind))} · {partner.nui
                      ? t("business.partner.nui", { nui: partner.nui }) : t("business.partner.noNui")}
                  </p>
                </div>
                {canEdit && <Link href={`/partners?edit=${partner.id}`} className="text-sm font-medium text-link underline"
                  aria-label={t("partners.editName", { name: partner.name })}>{t("partners.edit")}</Link>}
              </div>
            </Row>
          ))}
        </List> : <p className="text-ink-2">{t("partners.empty")}</p>}
      </Section>
    </>
  );
}
