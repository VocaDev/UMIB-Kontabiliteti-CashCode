// #226: Klientët with real clients, and who gets them.
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import sq from "../../messages/sq.json";

const resolveCompany = vi.fn();
const getFirmWorkload = vi.fn();
let mode = "firm";
vi.mock("@/modules/tenancy/queries", () => ({ resolveCompany, getFirmWorkload }));
vi.mock("@/components/shell/server", () => ({ readMode: async () => mode }));
vi.mock("@/components/shell/i18n", async () => import("../shell/i18n"));
vi.mock("@/components/business/i18n", () => ({ serverT: async () => ({ lang: "sq", t: (key: string) => key }) }));
vi.mock("@/components/business/parts", () => ({
  PageHeader: ({ title, lede, children }: { title: string; lede?: string; children?: React.ReactNode }) =>
    <header><h1>{title}</h1>{lede && <p>{lede}</p>}{children}</header>,
  LinkButton: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock("@/components/ui", async () => import("../ui"));
vi.mock("@/components/shell/open-client", async () => import("../shell/open-client"));
const calls: string[] = [];
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => calls.push("refresh"), push: (href: string) => calls.push(`push:${href}`) }) }));
vi.mock("@/messages/sq.json", async () => ({ default: (await import("../../messages/sq.json")).default }));
vi.mock("@/messages/en.json", async () => ({ default: (await import("../../messages/en.json")).default }));

const { readRealClients } = await import("./real-clients-screen");
const { RealClientList } = await import("./real-clients");
const { I18nProvider } = await import("../shell/i18n");
const { OpenClientContext, useOpenClient } = await import("../shell/open-client");
const { buttonClass } = await import("../ui");

const company = (id: string, name: string, nui: string | null, color: string | null) =>
  ({ id, name, nui, color, vat_registered: true });
const furra = company("c-furra", "Furra Dardania", "810000000", "#B4532A");
const market = company("c-market", "Market Fusha", null, null);
const workloads = [
  { company_id: "c-furra", company_name: "Furra Dardania", role: "accountant", drafts_waiting: 2, bank_lines_open: 3,
    documents_open: 1, requests_open: 4, months_open_before: 5, next_vat_date: "2026-11-20", vat_days_left: -10 },
  { company_id: "c-market", company_name: "Market Fusha", role: "admin", drafts_waiting: 0, bank_lines_open: 0,
    documents_open: 0, requests_open: 0, months_open_before: 0, next_vat_date: null, vat_days_left: null },
];

beforeEach(() => {
  mode = "firm";
  resolveCompany.mockReset();
  getFirmWorkload.mockReset();
});

describe("readRealClients", () => {
  it("joins real memberships to workload counts and marks the open client", async () => {
    resolveCompany.mockResolvedValue({ status: "ready", company: market, role: "admin",
      memberships: [{ company: furra, role: "accountant" }, { company: market, role: "admin" }] });
    getFirmWorkload.mockResolvedValue(workloads);
    expect(await readRealClients()).toEqual([
      { id: "c-furra", name: "Furra Dardania", nui: "810000000", color: "#B4532A", role: "accountant", open: false,
        vatRegistered: true, draftsWaiting: 2, bankLinesOpen: 3, documentsOpen: 1, requestsOpen: 4, monthsOpenBefore: 5,
        deadline: { date: "2026-11-20", daysLeft: -10 } },
      { id: "c-market", name: "Market Fusha", nui: "", color: "var(--link)", role: "admin", open: true,
        vatRegistered: true, draftsWaiting: 0, bankLinesOpen: 0, documentsOpen: 0, requestsOpen: 0, monthsOpenBefore: 0,
        deadline: null },
    ]);
    expect(getFirmWorkload).toHaveBeenCalledOnce();
  });

  it("gives no clients to a user with no membership, so the demo shows", async () => {
    resolveCompany.mockResolvedValue({ status: "noCompany" });
    expect(await readRealClients()).toBeNull();
    resolveCompany.mockResolvedValue({ status: "signedOut" });
    expect(await readRealClients()).toBeNull();
    resolveCompany.mockRejectedValue(new Error("no database"));
    await expect(readRealClients()).rejects.toThrow("no database");
  });

  it("isn't asked outside freelance mode", async () => {
    mode = "business";
    expect(await readRealClients()).toBeNull();
    expect(resolveCompany).not.toHaveBeenCalled();
  });
});

describe("RealClientList", () => {
  it("shows live counts, deadline status, VAT state, and the open action", () => {
    const opened: string[] = [];
    const html = renderToStaticMarkup(
      <I18nProvider initialLang="sq">
        <OpenClientContext value={(id) => opened.push(id)}>
          <RealClientList clients={workloads.map((row, i) => ({
            id: row.company_id, name: row.company_name, nui: i ? "" : "810000000", color: i ? "var(--link)" : "#B4532A",
            role: row.role as "accountant" | "admin", open: i === 0, vatRegistered: i === 0,
            draftsWaiting: row.drafts_waiting, bankLinesOpen: row.bank_lines_open, documentsOpen: row.documents_open,
            requestsOpen: row.requests_open, monthsOpenBefore: row.months_open_before,
            deadline: row.next_vat_date ? { date: row.next_vat_date, daysLeft: row.vat_days_left! } : null,
          }))} />
        </OpenClientContext>
      </I18nProvider>,
    );
    expect(html).toContain("Furra Dardania");
    expect(html).toContain("NUI 810000000");
    expect(html).toContain("Klientë të shfaqur: 2.");
    expect(html).toContain("me vonesë 10 ditë");
    expect(html).toContain("Draftet për miratim: 2");
    expect(html).toContain("Kërkesa të hapura: 4");
    expect(html).toContain("Dokumente për shqyrtim: 1");
    expect(html).toContain(sq["firm.real.accountant"]);
    expect(html).toContain(sq["firm.real.admin"]);
    expect(html).toContain(sq["firm.real.vatRegistered"]);
    expect(html).toContain(sq["firm.real.vatNotRegistered"]);
    expect(html.match(new RegExp(sq["firm.real.isOpen"], "g"))).toHaveLength(1);
    expect(html.match(new RegExp(`>${sq["firm.real.open"]}<`, "g"))).toHaveLength(2);
    // #271 review: hairline rows, not cards; no filled button per client (soft, the open one ghost).
    expect(html).toContain("divide-y");
    expect(html).not.toContain("sm:grid-cols-2");
    expect(html).toContain("/clients/new");
    expect(html).toContain(sq["firm.real.setup"]);
    expect(html.slice(html.indexOf("<ul"))).not.toContain(buttonClass("primary"));
    expect(html).toContain(buttonClass("soft"));
  });
});

describe("useOpenClient", () => {
  it("opens the client, goes to the page and renders the layout again (the month picker is the client's)", () => {
    calls.length = 0;
    function Probe() {
      useOpenClient()("c-market");
      return null;
    }
    renderToStaticMarkup(<OpenClientContext value={(id) => calls.push(`set:${id}`)}><Probe /></OpenClientContext>);
    expect(calls).toEqual(["set:c-market", "push:/today", "refresh"]);
  });
});
