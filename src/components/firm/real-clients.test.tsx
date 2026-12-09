// #226: Klientët with real clients, and who gets them.
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import sq from "../../messages/sq.json";

const resolveCompany = vi.fn();
let mode = "firm";
vi.mock("@/modules/tenancy/queries", () => ({ resolveCompany }));
vi.mock("@/components/shell/server", () => ({ readMode: async () => mode }));
vi.mock("@/components/shell/i18n", async () => import("../shell/i18n"));
vi.mock("@/components/business/i18n", () => ({ serverT: async () => ({ lang: "sq", t: (key: string) => key }) }));
vi.mock("@/components/business/parts", () => ({ PageHeader: () => null }));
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

beforeEach(() => {
  mode = "firm";
  resolveCompany.mockReset();
});

describe("readRealClients", () => {
  it("lists the companies resolveCompany gives in freelance mode, with the open one marked", async () => {
    resolveCompany.mockResolvedValue({ status: "ready", company: market, role: "admin",
      memberships: [{ company: furra, role: "accountant" }, { company: market, role: "admin" }] });
    expect(await readRealClients()).toEqual([
      { id: "c-furra", name: "Furra Dardania", nui: "810000000", color: "#B4532A", role: "accountant", open: false },
      { id: "c-market", name: "Market Fusha", nui: "", color: "var(--link)", role: "admin", open: true },
    ]);
  });

  it("gives no clients to a user with no membership, so the demo shows", async () => {
    resolveCompany.mockResolvedValue({ status: "noCompany" });
    expect(await readRealClients()).toBeNull();
    resolveCompany.mockResolvedValue({ status: "signedOut" });
    expect(await readRealClients()).toBeNull();
    resolveCompany.mockRejectedValue(new Error("no database"));
    expect(await readRealClients()).toBeNull();
  });

  it("isn't asked outside freelance mode", async () => {
    mode = "business";
    expect(await readRealClients()).toBeNull();
    expect(resolveCompany).not.toHaveBeenCalled();
  });
});

describe("RealClientList", () => {
  it("shows each client with its NUI, the user's role and the open one, and opens one on its journal", () => {
    const opened: string[] = [];
    const html = renderToStaticMarkup(
      <I18nProvider initialLang="sq">
        <OpenClientContext value={(id) => opened.push(id)}>
          <RealClientList clients={[
            { id: "c-furra", name: "Furra Dardania", nui: "810000000", color: "#B4532A", role: "accountant", open: true },
            { id: "c-market", name: "Market Fusha", nui: "", color: "var(--link)", role: "admin", open: false },
          ]} />
        </OpenClientContext>
      </I18nProvider>,
    );
    expect(html).toContain("Furra Dardania");
    expect(html).toContain("NUI 810000000");
    expect(html).toContain(sq["firm.real.accountant"]);
    expect(html).toContain(sq["firm.real.admin"]);
    expect(html.match(new RegExp(sq["firm.real.isOpen"], "g"))).toHaveLength(1);
    expect(html.match(new RegExp(`>${sq["firm.real.open"]}<`, "g"))).toHaveLength(2);
    // #271 review: hairline rows, not cards; no filled button per client (soft, the open one ghost).
    expect(html).toContain("divide-y");
    expect(html).not.toContain("sm:grid-cols-2");
    expect(html).not.toContain(buttonClass("primary"));
    expect(html).toContain(buttonClass("soft"));
  });
});

describe("useOpenClient", () => {
  it("opens the client, goes to the page and renders the layout again (the month picker is the client's)", () => {
    calls.length = 0;
    function Probe() {
      useOpenClient()("c-market", "/journal");
      return null;
    }
    renderToStaticMarkup(<OpenClientContext value={(id) => calls.push(`set:${id}`)}><Probe /></OpenClientContext>);
    expect(calls).toEqual(["set:c-market", "push:/journal", "refresh"]);
  });
});
