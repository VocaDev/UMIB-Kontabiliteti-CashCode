import { serverT } from "@/components/business/i18n";
import { resolveAuditCompany } from "@/modules/audit/context";
import { HISTORY_EXPORT_LIMIT, readAuditFilters, type AuditRow } from "@/modules/audit/history";
import { auditCsv } from "@/modules/audit/history-csv";
import { auditActorNames, readAuditRows } from "@/modules/audit/history-queries";
import { csvResponse } from "@/modules/exports/csv";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const filters = readAuditFilters(params);
  if (!filters) return new Response(null, { status: 400 });

  try {
    const result = await resolveAuditCompany(params.get("company"));
    if (result.status === "signedOut") return new Response(null, { status: 401 });
    if (result.status !== "ready" || !result.context) return new Response(null, { status: 404 });
    const { context } = result;
    const rows: AuditRow[] = [];
    let cursor: AuditRow | null = null;
    const batchSize = 500;
    for (;;) {
      const page = await readAuditRows(context, filters, cursor, Math.min(batchSize, HISTORY_EXPORT_LIMIT + 1 - rows.length));
      rows.push(...page);
      if (rows.length > HISTORY_EXPORT_LIMIT) {
        const { t } = await serverT();
        return new Response(t("audit.exportLimit"), { status: 413 });
      }
      if (page.length < batchSize) break;
      cursor = page.at(-1)!;
    }
    const [names, { t }] = await Promise.all([auditActorNames(context, rows), serverT()]);
    return csvResponse(auditCsv(rows, names, t), "audit-trail.csv");
  } catch {
    return new Response(null, { status: 500 });
  }
}
