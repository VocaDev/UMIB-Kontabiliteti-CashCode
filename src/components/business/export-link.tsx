// A download that looks like a soft Button. A plain link, so the browser saves the file the route returns.
import type { ReactNode } from "react";
import { buttonClass } from "@/components/ui";
import { periodKey, type Period } from "@/modules/periods/calendar";

export function ExportLink({ path, period, params, label, children }: {
  path: "/api/export/vat-books" | "/api/export/journal" | "/api/export/trial-balance" | "/api/export/general-ledger"
    | "/api/export/income-statement" | "/api/export/balance-sheet";
  period: Period; params?: Record<string, string>; label?: string; children: ReactNode;
}) {
  const query = new URLSearchParams({ ...params, period: periodKey(period) });
  return (
    <a href={`${path}?${query}`} download aria-label={label}
      className={buttonClass("soft")}>
      {children}
    </a>
  );
}
