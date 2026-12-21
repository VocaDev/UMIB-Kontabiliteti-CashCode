import type { FirmWorkload } from "../../modules/tenancy/queries";
import type { Badges } from "./nav-config";

/**
 * The counts beside the freelance menu. The office pages count every client; the bank and the VAT belong to
 * the open one. Real numbers from firm_workload, one query for all clients, or no badge at all.
 */
export function workloadBadges(rows: FirmWorkload[], openId: string): Badges {
  const open = rows.find((row) => row.company_id === openId);
  const total = (count: (row: FirmWorkload) => number) => rows.reduce((sum, row) => sum + count(row), 0);
  return {
    clients: rows.length,
    approve: total((row) => row.drafts_waiting),
    // Documents nobody has finished with yet, not the ones that are already in the books.
    documents: total((row) => row.documents_open),
    reconciliation: open?.bank_lines_open,
    vat: open?.vat_days_left === 0 ? "today" : undefined,
  };
}
