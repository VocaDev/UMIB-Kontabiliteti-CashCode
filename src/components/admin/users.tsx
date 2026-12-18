// Përdoruesit (#243): who has an account, the kind they chose, and how many companies they are in.
import { serverT } from "@/components/business/i18n";
import { Note, PageHeader } from "@/components/business/parts";
import { TextField } from "@/components/ui";
import { listUsers, requirePlatformAdmin } from "@/modules/admin";
import { AdminTable, FilterForm, Pager, TwoLines, formatDay, formatMoment } from "./parts";

export async function UsersScreen({ search, page }: { search: string; page: number }) {
  const db = await requirePlatformAdmin();
  const [{ t }, { rows, more }] = await Promise.all([serverT(), listUsers(db, { search, page })]);
  return (
    <>
      <PageHeader title={t("nav.users")} lede={t("admin.users.lede")} />
      <Note>{t("admin.note")}</Note>
      <FilterForm path="/users" label={t("nav.users")} submit={t("admin.search")} active={Boolean(search)} t={t}>
        <div className="sm:w-80">
          <TextField key={search} label={t("admin.users.search")} name="q" type="search" maxLength={100} defaultValue={search} />
        </div>
      </FilterForm>
      <AdminTable caption={t("nav.users")} rows={rows} rowKey={(user) => user.id} empty={t(search ? "admin.noMatch" : "admin.users.none")} columns={[
        { header: t("admin.users.user"), cell: (user) => <TwoLines title={user.full_name || user.email || ""} sub={user.full_name ? user.email : null} /> },
        { header: t("admin.users.type"), cell: (user) => t(user.account_type === "accountant" ? "admin.users.accountant" : "admin.users.business") },
        { header: t("admin.users.companies"), number: true, cell: (user) => user.companies },
        { header: t("admin.users.created"), cell: (user) => formatDay(user.created_at) },
        { header: t("admin.users.lastSignIn"), cell: (user) => user.last_sign_in_at ? formatMoment(user.last_sign_in_at) : <span className="text-ink-3">{t("admin.users.never")}</span> },
      ]} />
      <Pager path="/users" params={{ q: search }} page={page} more={more} t={t} />
    </>
  );
}
