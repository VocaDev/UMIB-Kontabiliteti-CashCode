import type { T } from "../../components/business/i18n";
import { text, toCsv } from "../exports/csv";
import { auditPresentation, type AuditRow } from "./history";

export function auditCsv(rows: AuditRow[], names: ReadonlyMap<string, string>, t: T) {
  return toCsv([
    [t("audit.time"), t("audit.person"), t("audit.action"), t("export.description")],
    ...rows.map((row) => {
      const { person, action, description } = auditPresentation(row, names, t);
      return [row.at, text(person.trimStart()), text(action.trimStart()), text(description.trimStart())];
    }),
  ]);
}
