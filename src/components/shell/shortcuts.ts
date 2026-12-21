import { HOME, menuPages, type Mode, type Section } from "./nav-config";

export function destinations(mode: Mode) {
  const menu = menuPages(mode);
  const keys: Record<string, Section> = {
    h: HOME[mode], a: "approve", j: "journal", i: "invoices", b: "reconciliation", t: "vat",
    r: mode === "business" ? "business-reports" : "reports",
  };
  return Object.entries(keys).filter(([, page]) => menu.includes(page));
}

export function blockedShortcut(target: { closest: (selector: string) => unknown } | null, dialog: boolean) {
  return dialog || !!target?.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"]');
}
