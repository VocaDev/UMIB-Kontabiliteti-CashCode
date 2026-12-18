// Kompanitë (#243): how many people, when it was made, and whether its books move. Never an amount.
import { formatDate, serverT } from "@/components/business/i18n";
import { Note, PageHeader } from "@/components/business/parts";
import { TextField } from "@/components/ui";
import { listCompanies, requirePlatformAdmin } from "@/modules/admin";
import { AdminTable, FilterForm, Pager, TwoLines, formatDay } from "./parts";

export async function CompaniesScreen({ search, page }: { search: string; page: number }) {
  const db = await requirePlatformAdmin();
  const [{ t }, { rows, more }] = await Promise.all([serverT(), listCompanies(db, { search, page })]);
  return (
    <>
      <PageHeader title={t("nav.companies")} lede={t("admin.companies.lede")} />
      <Note>{t("admin.note")}</Note>
      <FilterForm path="/companies" label={t("nav.companies")} submit={t("admin.search")} active={Boolean(search)} t={t}>
        <div className="sm:w-80">
          <TextField key={search} label={t("admin.companies.search")} name="q" type="search" maxLength={100} defaultValue={search} />
        </div>
      </FilterForm>
      <AdminTable caption={t("nav.companies")} rows={rows} rowKey={(company) => company.id} empty={t(search ? "admin.noMatch" : "admin.companies.none")} columns={[
        { header: t("admin.company"), cell: (company) => <TwoLines title={company.name} sub={company.nui && t("client.nui", { nui: company.nui })} /> },
        { header: t("admin.companies.members"), number: true, cell: (company) => company.members },
        { header: t("admin.companies.created"), cell: (company) => formatDay(company.created_at) },
        { header: t("admin.companies.lastEntry"), cell: (company) => company.last_entry_date ? formatDate(company.last_entry_date) : <span className="text-ink-3">{t("admin.companies.noEntry")}</span> },
        { header: t("admin.companies.openMonths"), number: true, cell: (company) => company.open_months },
      ]} />
      <Pager path="/companies" params={{ q: search }} page={page} more={more} t={t} />
    </>
  );
}
