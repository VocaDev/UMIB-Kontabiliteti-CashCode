import type { IconName } from "./icons";
import type { MessageKey } from "./messages";

// The four modes of product version 2 (notes/product-spec.md, section 2):
// a freelance accountant, an owner who keeps their own books, the CEO of a
// freelancer's client, and the platform admin.
export const MODES = ["firm", "business", "owner", "admin"] as const;
export type Mode = (typeof MODES)[number];

export const MODE_LABELS: Record<Mode, MessageKey> = {
  firm: "mode.firm",
  business: "mode.business",
  owner: "mode.owner",
  admin: "mode.admin",
};

// Every page, keyed by its URL. A page can appear in several menus.
// The comments give the matching id in NAV in design/index.html.
export const SECTIONS = {
  clients: { label: "nav.clients", icon: "clients" }, // firm
  approve: { label: "nav.approve", icon: "approve" }, // approve
  documents: { label: "nav.documents", icon: "inbox" }, // docs
  today: { label: "nav.today", icon: "today" }, // co
  journal: { label: "nav.journal", icon: "journal" }, // journal
  invoices: { label: "nav.invoices", icon: "invoice" }, // inv
  partners: { label: "nav.partners", icon: "partners" }, // partners
  bank: { label: "nav.bank", icon: "bank" }, // bank
  reconciliation: { label: "nav.reconciliation", icon: "reconcile" }, // rec
  vat: { label: "nav.vat", icon: "vat" }, // vat
  reports: { label: "nav.reports", icon: "reports" }, // reports
  "chart-of-accounts": { label: "nav.chartOfAccounts", icon: "accounts" }, // coa
  periods: { label: "nav.periods", icon: "lock" }, // periods
  "import-export": { label: "nav.importExport", icon: "importExport" }, // io
  "audit-trail": { label: "nav.auditTrail", icon: "audit" }, // audit
  verification: { label: "nav.verification", icon: "verify" }, // verify
  "business-summary": { label: "nav.summary", icon: "summary" }, // bhome
  "business-documents": { label: "nav.businessDocuments", icon: "upload" }, // bdocs
  sales: { label: "nav.sales", icon: "invoice" }, // bsales
  expenses: { label: "nav.expenses", icon: "expenses" }, // bexp
  "business-bank": { label: "nav.businessBank", icon: "bank" }, // bbank
  month: { label: "nav.month", icon: "calendar" }, // bmonth
  "business-reports": { label: "nav.reports", icon: "reports" }, // breports
  accountant: { label: "nav.accountant", icon: "team" }, // bacc
  summary: { label: "nav.summary", icon: "summary" }, // own
  "send-documents": { label: "nav.sendDocuments", icon: "upload" }, // upload
  users: { label: "nav.users", icon: "team" }, // ausers
  companies: { label: "nav.companies", icon: "clients" }, // acos
  "background-jobs": { label: "nav.backgroundJobs", icon: "today" }, // ajobs
  "ai-usage": { label: "nav.aiUsage", icon: "reports" }, // aai
  // No menu item: opened from the user's name at the bottom of the sidebar.
  settings: { label: "nav.settings", icon: "settings" },
} as const satisfies Record<string, { label: MessageKey; icon: IconName }>;

export type Section = keyof typeof SECTIONS;

// A menu group: a translated title and its items. The title "client" stands for
// the open client in firm mode ("Klienti i hapur: …") and the company name otherwise.
export type MenuGroup = { title: "client" | MessageKey; items: Section[] };

// One menu per mode, as in NAV in design/index.html.
export const MENUS: Record<Mode, MenuGroup[]> = {
  firm: [
    { title: "nav.group.office", items: ["clients", "approve", "documents"] },
    {
      title: "client",
      items: [
        "today",
        "journal",
        "invoices",
        "partners",
        "bank",
        "reconciliation",
        "vat",
        "reports",
        "chart-of-accounts",
        "periods",
        "import-export",
        "audit-trail",
        "verification",
      ],
    },
  ],
  business: [
    {
      title: "client",
      items: ["business-summary", "business-documents", "sales", "expenses", "business-bank", "month", "business-reports", "accountant"],
    },
    { title: "nav.group.accountantView", items: ["journal", "chart-of-accounts", "verification"] },
  ],
  owner: [{ title: "client", items: ["summary", "invoices", "reports", "send-documents", "verification"] }],
  admin: [{ title: "nav.group.platform", items: ["users", "companies", "background-jobs", "ai-usage"] }],
};

// The page each mode opens on.
export const HOME: Record<Mode, Section> = { firm: "clients", business: "business-summary", owner: "summary", admin: "users" };

// In firm mode these pages cover all clients, so the top bar shows the firm, not a client.
export const FIRM_LEVEL: readonly Section[] = ["clients", "approve", "documents"];

// Only the freelancer and the business owner have settings to open from their name.
export const HAS_SETTINGS: readonly Mode[] = ["firm", "business"];

export function isSection(value: string): value is Section {
  return Object.hasOwn(SECTIONS, value);
}

export function sectionFromPath(pathname: string): Section | null {
  const first = pathname.split("/")[1] ?? "";
  return isSection(first) ? first : null;
}
