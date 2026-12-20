import type { FirmWorkload } from "../../modules/tenancy/queries";
import type { Badges } from "./nav-config";
export function workloadBadges(rows: FirmWorkload[], selectedId: string): Badges {
  const selected = rows.find(row => row.company_id === selectedId);
  return {
    clients: rows.length,
    approve: rows.reduce((sum,row)=>sum+row.drafts_waiting,0),
    documents: rows.reduce((sum,row)=>sum+row.documents_open,0),
    reconciliation: selected?.bank_lines_open,
    vat: selected?.vat_days_left === 0 ? "today" : undefined,
  };
}
