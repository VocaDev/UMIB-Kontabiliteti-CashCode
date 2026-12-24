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
  "account-card": { label: "ceo.reports.card", icon: "accounts" },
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
  "daily-till": { label: "nav.dailyTill", icon: "receipt" }, // bz
  salaries: { label: "nav.salaries", icon: "salary" }, // bpay
  equipment: { label: "nav.equipment", icon: "equipment" }, // bassets
  "vat-special-cases": { label: "nav.vatSpecialCases", icon: "vat" }, // bvatx
  deadlines: { label: "nav.deadlines", icon: "deadline" }, // bdl
  "year-end": { label: "nav.yearEnd", icon: "yearEnd" }, // byear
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

// A menu entry: a page, or a main item with related pages in a submenu below it (#87).
// A main item is a page itself (`page`), or only a name that opens its first page (`heading`).
export type MenuItem =
  | Section
  | { page: Section; sub: readonly Section[] }
  | { heading: MessageKey; icon: IconName; sub: readonly [Section, ...Section[]] };

// A menu group: a translated title and its items. The title "client" stands for
// the open client in firm mode ("Klienti i hapur: …") and the company name otherwise.
export type MenuGroup = { title: "client" | MessageKey; items: readonly MenuItem[] };

// One menu per mode, as in NAV in design/index.html. Only the main items show, so every
// menu fits a laptop screen and the phone drawer without scrolling.
export const MENUS: Record<Mode, MenuGroup[]> = {
  firm: [
    { title: "nav.group.office", items: ["clients", "approve", "documents"] },
    {
      title: "client",
      items: [
        "today",
        { page: "journal", sub: ["chart-of-accounts", "account-card", "audit-trail", "verification"] },
        { page: "invoices", sub: ["partners"] },
        { heading: "nav.heading.bank", icon: "bank", sub: ["bank", "reconciliation"] },
        { heading: "nav.heading.vatPeriods", icon: "vat", sub: ["vat", "vat-special-cases", "periods", "year-end"] },
        "reports",
        "import-export",
      ],
    },
  ],
  business: [
    {
      title: "client",
      items: [
        "business-summary",
        { page: "business-documents", sub: ["daily-till"] },
        "sales",
        { page: "expenses", sub: ["salaries", "equipment"] },
        "business-bank",
        { page: "month", sub: ["vat-special-cases", "deadlines", "year-end"] },
        "business-reports",
        "import-export",
        "accountant",
        { page: "journal", sub: ["chart-of-accounts", "account-card", "audit-trail", "verification"] },
      ],
    },
  ],
  owner: [{ title: "client", items: ["summary", "invoices", "reports", "send-documents", "verification"] }],
  admin: [{ title: "nav.group.platform", items: ["users", "companies", "background-jobs", "ai-usage"] }],
};

// A menu entry in one shape. `href` is the page the main item opens, and it names the
// submenu. `page` is the main item's own page: null for a heading, which has none.
export type MenuNode = { label: MessageKey; icon: IconName; href: Section; page: Section | null; sub: readonly Section[] };

export function menuNode(item: MenuItem): MenuNode {
  if (typeof item !== "string" && "heading" in item) return { label: item.heading, icon: item.icon, href: item.sub[0], page: null, sub: item.sub };
  const page = typeof item === "string" ? item : item.page;
  return { ...SECTIONS[page], href: page, page, sub: typeof item === "string" ? [] : item.sub };
}

const menuNodes = (mode: Mode) => MENUS[mode].flatMap((group) => group.items.map(menuNode));

// Every page a mode can open, once and in menu order, with the pages inside submenus.
// The search (Ctrl K) reads this list, so a page in a submenu is still found.
export function menuPages(mode: Mode): Section[] {
  const pages = menuNodes(mode).flatMap((node) => (node.page ? [node.page, ...node.sub] : node.sub));
  return HAS_SETTINGS.includes(mode) ? [...pages, "settings"] : pages;
}

// The main item whose submenu holds the page: its own page or one of the pages below it.
// That submenu is open while the user is on the page.
export function submenuOf(mode: Mode, section: Section | null): Section | null {
  if (!section) return null;
  return menuNodes(mode).find((node) => node.sub.length > 0 && (node.page === section || node.sub.includes(section)))?.href ?? null;
}

// A badge is a count, or "today" for a deadline that is due today.
export type Badge = number | "today";
export type Badges = Partial<Record<Section, Badge>>;

// The badge of a main item. While its submenu is folded, the badges of the hidden pages
// add up on it, and "today" wins over a count. A heading has no page, so no badge of its own.
export function menuBadge(node: MenuNode, badges: Badges, open: boolean): Badge | null {
  const shown = [node.page, ...(open ? [] : node.sub)].flatMap((page) => (page ? [badges[page]] : []));
  if (shown.includes("today")) return "today";
  const total = shown.reduce<number>((sum, badge) => sum + (typeof badge === "number" ? badge : 0), 0);
  return total > 0 ? total : null;
}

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
  if (first === "opening-balances") return "month";
  return isSection(first) ? first : null;
}
