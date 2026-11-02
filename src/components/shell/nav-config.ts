import type { IconName } from "./icons";
import type { MessageKey } from "./messages";

// The tier 1 user modes from notes/product-spec.md. The auditor mode is tier 2.
export const MODES = ["firm", "company", "owner"] as const;
export type Mode = (typeof MODES)[number];

export const MODE_LABELS: Record<Mode, MessageKey> = {
  firm: "mode.firm",
  company: "mode.company",
  owner: "mode.owner",
};

// Every page, keyed by its URL. A page can appear in several menus.
export const SECTIONS = {
  clients: { label: "nav.clients", icon: "clients" },
  documents: { label: "nav.documents", icon: "inbox" },
  today: { label: "nav.today", icon: "today" },
  journal: { label: "nav.journal", icon: "journal" },
  invoices: { label: "nav.invoices", icon: "invoice" },
  partners: { label: "nav.partners", icon: "partners" },
  bank: { label: "nav.bank", icon: "bank" },
  reconciliation: { label: "nav.reconciliation", icon: "reconcile" },
  vat: { label: "nav.vat", icon: "vat" },
  reports: { label: "nav.reports", icon: "reports" },
  "chart-of-accounts": { label: "nav.chartOfAccounts", icon: "accounts" },
  periods: { label: "nav.periods", icon: "lock" },
  "import-export": { label: "nav.importExport", icon: "importExport" },
  "audit-trail": { label: "nav.auditTrail", icon: "audit" },
  summary: { label: "nav.summary", icon: "summary" },
  "send-documents": { label: "nav.sendDocuments", icon: "upload" },
  // No menu item: opened from the user's name at the bottom of the sidebar.
  settings: { label: "nav.settings", icon: "settings" },
} as const satisfies Record<string, { label: MessageKey; icon: IconName }>;

export type Section = keyof typeof SECTIONS;

// "office" is the firm level; "client" is the open client (firm) or the user's company.
export type MenuGroup = { heading: "office" | "client"; items: Section[] };

// One menu per mode, as in the sidebar of design/index.html (tier 1 pages only).
export const MENUS: Record<Mode, MenuGroup[]> = {
  firm: [
    { heading: "office", items: ["clients", "documents"] },
    {
      heading: "client",
      items: ["today", "journal", "invoices", "partners", "bank", "reconciliation", "vat", "reports", "chart-of-accounts", "periods", "import-export", "audit-trail"],
    },
  ],
  company: [
    {
      heading: "client",
      items: ["today", "documents", "journal", "invoices", "partners", "bank", "reconciliation", "vat", "reports", "chart-of-accounts", "periods", "import-export", "audit-trail"],
    },
  ],
  owner: [{ heading: "client", items: ["summary", "invoices", "reports", "send-documents"] }],
};

// The page each mode opens on.
export const HOME: Record<Mode, Section> = { firm: "clients", company: "today", owner: "summary" };

// In firm mode these pages cover all clients, so the top bar shows the firm, not a client.
export const FIRM_LEVEL: readonly Section[] = ["clients", "documents"];

export function isSection(value: string): value is Section {
  return Object.hasOwn(SECTIONS, value);
}

export function sectionFromPath(pathname: string): Section | null {
  const first = pathname.split("/")[1] ?? "";
  return isSection(first) ? first : null;
}
