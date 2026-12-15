// #271 review: the note above a real client's books is the outlined Note, and the sample pages say
// they don't show the open real client yet.
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

let answer: unknown = null;
const resolveCompany = vi.fn(async () => {
  if (answer instanceof Error) throw answer;
  return answer;
});
vi.mock("@/modules/tenancy/queries", () => ({ resolveCompany }));
vi.mock("@/lib/demo", () => ({ getCompany: async () => ({ name: "Arberia Tech" }) }));
vi.mock("@/components/business/i18n", () => ({
  serverT: async () => ({ lang: "sq", t: (key: string, vars?: Record<string, string>) => `${key}:${vars?.company ?? ""}` }),
}));
vi.mock("@/components/business/parts", () => ({ Note: ({ children }: { children: string }) => `<note>${children}</note>` }));

const { DemoBooksNote, RealBooksNote } = await import("./demo-note");
const html = async (node: Promise<React.ReactNode>) => renderToStaticMarkup(<>{await node}</>);

beforeEach(() => {
  answer = null;
});

describe("RealBooksNote", () => {
  it("is the outlined note, not a green block", async () => {
    const out = await html(RealBooksNote({ company: "Furra" }));
    expect(out).toContain("&lt;note&gt;firm.realBooks:Furra&lt;/note&gt;");
    expect(out).not.toContain("bg-ok-bg");
  });
});

describe("DemoBooksNote", () => {
  it("says the page doesn't show the open real client yet", async () => {
    answer = { status: "ready", company: { name: "Furra" } };
    const out = await html(DemoBooksNote({ companyId: "demo" }));
    expect(out).toContain("firm.demoBooksReal:Furra");
    expect(out).not.toContain("firm.demoBooks:");
  });

  it("keeps the demo text without a real client, or when the database can't be read", async () => {
    answer = { status: "noCompany" };
    expect(await html(DemoBooksNote({ companyId: "demo" }))).toContain("firm.demoBooks:Arberia Tech");
    answer = new Error("down");
    expect(await html(DemoBooksNote({ companyId: "demo" }))).toContain("firm.demoBooks:Arberia Tech");
  });
});
