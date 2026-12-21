import Link from "next/link";
import { redirect, unstable_rethrow } from "next/navigation";
import { pageMetadata, serverT } from "@/components/business/i18n";
import { LinkButton, PageHeader } from "@/components/business/parts";
import { NoClients } from "@/components/firm/no-clients";
import { readMode } from "@/components/shell/server";
import { buttonClass } from "@/components/ui";
import { resolveAuditCompany } from "@/modules/audit/context";
import { auditCursor, auditPresentation, AUDIT_ACTIONS, filterActions, HISTORY_PAGE_SIZE, readAuditCursor, readAuditFilters } from "@/modules/audit/history";
import { auditActorNames, readAuditRows } from "@/modules/audit/history-queries";

export const generateMetadata = () => pageMetadata("nav.auditTrail");

const control = "mt-1 h-10 min-w-0 w-full rounded-(--r) border border-input bg-field px-2 text-base sm:h-9 sm:text-sm";
const selectedValue = (params: URLSearchParams, key: string) => params.get(key) ?? "";

export default async function AuditPage(props: PageProps<"/audit-trail">) {
  try {
    return await renderAuditPage(props);
  } catch (error) {
    unstable_rethrow(error);
    const { t } = await serverT();
    return <><PageHeader title={t("nav.auditTrail")} /><p role="alert" className="text-bad">{t("data.error")}</p></>;
  }
}

async function renderAuditPage({ searchParams }: PageProps<"/audit-trail">) {
  const [{ t, lang }, search] = await Promise.all([serverT(), searchParams]);
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(search)) if (typeof value === "string") params.set(key, value);
  const filters = readAuditFilters(params);
  const cursor = readAuditCursor(params.get("before"));
  const title = t("nav.auditTrail");

  const result = await resolveAuditCompany(params.get("company"));
  if (result.status === "signedOut") redirect("/kycu?next=/audit-trail");
  if (result.status === "noCompany" && await readMode() === "firm") return <NoClients title={title} />;
  if (result.status !== "ready") {
    return <><PageHeader title={title} /><p>{t(result.status === "noCompany" ? "data.noCompany" : "data.companyUnavailable")}</p></>;
  }
  const { context, choices } = result;
  const batch = context && filters ? await readAuditRows(context, filters, cursor, HISTORY_PAGE_SIZE + 1) : [];
  const rows = batch.slice(0, HISTORY_PAGE_SIZE);
  const names = context && filters ? await auditActorNames(context, rows, true) : new Map<string, string>();
  const people = [...names].sort((a, b) => a[1].localeCompare(b[1], lang));
  if (filters?.person && !["ai", "system"].includes(filters.person) && !names.has(filters.person)) {
    people.push([filters.person, t("audit.unknown")]);
  }

  params.delete("before");
  if (context) params.set("company", context.company.id);
  const exportUrl = `/api/export/audit-trail?${params}`;
  const detailQuery = new URLSearchParams(context ? { company: context.company.id } : {});
  const time = new Intl.DateTimeFormat(lang, { timeZone: "Europe/Belgrade", dateStyle: "short", timeStyle: "short" });
  const headers = [t("audit.time"), t("audit.person"), t("audit.action"), t("export.description")];

  return (
    <>
      <PageHeader title={title} lede={context?.company.name}>
        {context && filters && <a download className={buttonClass("soft")} href={exportUrl}>{t("audit.csv")}</a>}
      </PageHeader>
      <form action="/audit-trail" className="mb-4 grid grid-cols-2 items-end gap-3 sm:flex sm:flex-wrap">
        {result.mode === "firm" && <label className="col-span-2 min-w-0 text-[13px] text-ink-2">
          {t("data.chooseCompany")}
          <select className={`${control} sm:max-w-56`} name="company" defaultValue={context?.company.id ?? ""} required>
            <option value="">{t("data.chooseCompany")}</option>
            {choices.map(({ company }) => <option key={company.id} value={company.id}>{company.name}</option>)}
          </select>
        </label>}
        <label className="min-w-0 text-[13px] text-ink-2">{t("audit.person")}
          <select className={`${control} sm:max-w-48`} name="person" defaultValue={selectedValue(params, "person")}>
            <option value="">{t("audit.all")}</option>
            <option value="ai">{t("audit.ai")}</option><option value="system">{t("audit.system")}</option>
            {people.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <label className="min-w-0 text-[13px] text-ink-2">{t("audit.action")}
          <select className={`${control} sm:max-w-56`} name="action" defaultValue={selectedValue(params, "action")}>
            <option value="">{t("audit.all")}</option>
            {filterActions.map((action) => <option key={action} value={action}>{t(AUDIT_ACTIONS[action])}</option>)}
          </select>
        </label>
        <label className="min-w-0 text-[13px] text-ink-2">{t("audit.from")}
          <input className={control} name="from" type="date" defaultValue={selectedValue(params, "from")} />
        </label>
        <label className="min-w-0 text-[13px] text-ink-2">{t("audit.to")}
          <input className={control} name="to" type="date" defaultValue={selectedValue(params, "to")} />
        </label>
        <button className={buttonClass("soft")} type="submit">{t("audit.filter")}</button>
      </form>

      {!filters ? <p role="alert" className="text-bad">{t("audit.badFilters")}</p>
        : !context ? <p className="text-ink-2">{t("data.chooseCompany")}</p>
        : !rows.length ? <p className="text-ink-2">{t("audit.empty")}</p>
        : <div className="max-w-full overflow-x-auto rounded-(--r-lg) border border-rule-2" tabIndex={0} role="region" aria-label={title}>
          <table className="w-full min-w-[32rem] border-collapse text-left text-sm">
            <thead className="bg-head"><tr>{headers.map((header) =>
              <th key={header} scope="col" className="px-3 py-1.5 text-[13px] font-medium text-ink-2">{header}</th>)}</tr></thead>
            <tbody>{rows.map((row) => {
              const item = auditPresentation(row, names, t);
              const period = row.entity === "periods" ? row.entity_id : null;
              const target = item.entryId ? `entry/${item.entryId}` : period ? `period/${period}` : `event/${row.id}`;
              return <tr key={row.id} className="border-t border-rule align-top">
                <td className="px-3 py-1.5 whitespace-nowrap text-ink-2 tabular-nums"><time dateTime={row.at}>{time.format(new Date(row.at))}</time></td>
                <td className="px-3 py-1.5 wrap-anywhere">{item.person}</td>
                <td className="px-3 py-1.5 wrap-anywhere">{item.action}</td>
                <td className="px-3 py-1.5 wrap-anywhere"><Link className="text-link underline" href={`/audit-trail/${target}?${detailQuery}`}>{item.description}</Link></td>
              </tr>;
            })}</tbody>
          </table>
        </div>}
      {batch.length > HISTORY_PAGE_SIZE && <div className="mt-4">
        <LinkButton href={`/audit-trail?${params}&before=${encodeURIComponent(auditCursor(rows.at(-1)!))}`}>
          {t("audit.more")}
        </LinkButton>
      </div>}
    </>
  );
}
