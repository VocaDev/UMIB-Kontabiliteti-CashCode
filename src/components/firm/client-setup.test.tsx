// "Klient i ri", the steps page (#234): each step is read from the books, so it shows where the client stands.
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const resolveCompany = vi.fn();
const getActiveOpening = vi.fn();
vi.mock("@/modules/tenancy/queries", () => ({ resolveCompany }));
vi.mock("@/modules/ledger/opening-queries", () => ({ getActiveOpening }));
vi.mock("@/components/business/i18n", () => ({
  serverT: async () => ({ lang: "sq", t: (key: string, vars?: Record<string, unknown>) => key + (vars ? JSON.stringify(vars) : "") }),
}));
vi.mock("@/components/business/parts", async () => ({
  PageHeader: ({ title }: { title: string }) => `<h1>${title}</h1>`,
  Note: ({ children }: { children: string }) => `<p>${children}</p>`,
  List: ({ children }: { children: unknown }) => children,
  Row: ({ children, aside }: { children: unknown; aside: unknown }) => [children, aside],
}));
vi.mock("@/components/ui", async () => ({ StatusTag: ({ children, tone }: { children: string; tone: string }) => `[${tone}:${children}]` }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: string }) => `<a href="${href}">${children}</a>` }));

const { ClientSetup } = await import("./client-setup");
const company = { id: "c1", name: "Furra", nui: "810000000", color: null, vat_registered: true };
const db = (count: number) => ({ from: () => ({ select: () => ({ eq: async () => ({ count }) }) }) });
const render = async () => renderToStaticMarkup(await ClientSetup());

beforeEach(() => {
  resolveCompany.mockReset();
  getActiveOpening.mockReset();
});

describe("ClientSetup", () => {
  it("says no client is open when there is none, or when the user only owns the company", async () => {
    resolveCompany.mockResolvedValue({ status: "noCompany" });
    expect(await render()).toContain("clientSetup.none");
    resolveCompany.mockResolvedValue({ status: "ready", role: "owner", company, db: db(5) });
    expect(await render()).toContain("clientSetup.none");
  });

  it("shows the opening balances as to do until an opening entry is posted", async () => {
    resolveCompany.mockResolvedValue({ status: "ready", role: "admin", company, db: db(120) });
    getActiveOpening.mockResolvedValue(null);
    const html = await render();
    expect(html).toContain("[warn:clientSetup.todo]");
    expect(html).toContain("clientSetup.openingDo");
    expect(html).toContain("clientSetup.chartCount{&quot;count&quot;:120}");
    expect(html).toContain("/opening-balances");
  });

  it("shows every step done once the opening entry is posted", async () => {
    resolveCompany.mockResolvedValue({ status: "ready", role: "accountant", company, db: db(120) });
    getActiveOpening.mockResolvedValue({ id: "e1" });
    const html = await render();
    expect(html).not.toContain("clientSetup.todo");
    expect(html).toContain("clientSetup.openingSee");
  });

  it("shows the chart step as to do when the chart has no accounts", async () => {
    resolveCompany.mockResolvedValue({ status: "ready", role: "admin", company, db: db(0) });
    getActiveOpening.mockResolvedValue({ id: "e1" });
    expect(await render()).toContain("[warn:clientSetup.todo]");
  });
});
