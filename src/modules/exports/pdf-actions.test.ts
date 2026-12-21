import { beforeEach, describe, expect, it, vi } from "vitest";
import { after } from "next/server";
import { wakeWorker } from "../ai/wake";
import { resolveCompany } from "../tenancy/queries";
import { requestPdf } from "./pdf-actions";

vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT ${url}`);
  }),
}));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("../ai/wake", () => ({ wakeWorker: vi.fn() }));
vi.mock("../tenancy/queries", () => ({ resolveCompany: vi.fn() }));

const ID = "11111111-1111-4111-8111-111111111111";
const rpc = vi.fn();

function signIn() {
  vi.mocked(resolveCompany).mockResolvedValue({
    status: "ready", db: { rpc }, company: { id: "company-a" }, role: "admin", memberships: [],
  } as never);
}

function form(values: Record<string, string> = {}) {
  const input = new FormData();
  for (const [key, value] of Object.entries({ kind: "reports", target: ID, back: "/business-reports", ...values })) {
    input.set(key, value);
  }
  return input;
}

/** Runs the action and returns the address it redirected to. */
async function redirectedTo(input: FormData): Promise<string> {
  try {
    await requestPdf(input);
  } catch (error) {
    return (error as Error).message.replace("REDIRECT ", "");
  }
  throw new Error("The action did not redirect");
}

beforeEach(() => {
  vi.clearAllMocks();
  rpc.mockReset();
  signIn();
  rpc.mockResolvedValue({ data: "job-1", error: null });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("requestPdf", () => {
  it("happy path with the default form", async () => {
    const url = await redirectedTo(form());
    expect(url).toBe("/business-reports?pdf=job-1");
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("request_export_pdf", { p_company_id: "company-a", p_kind: "reports", p_target_id: ID });
    expect(after).toHaveBeenCalledTimes(1);
    const callback = vi.mocked(after).mock.calls[0][0] as () => void;
    callback();
    expect(wakeWorker).toHaveBeenCalledTimes(1);
  });

  it("Invoice PDF", async () => {
    const back = `/sales/${ID}`;
    const url = await redirectedTo(form({ kind: "invoice", back }));
    expect(url).toBe(`${back}?pdf=job-1`);
    expect(rpc).toHaveBeenCalledWith("request_export_pdf", { p_company_id: "company-a", p_kind: "invoice", p_target_id: ID });
  });

  it.each(["vat_sales", "vat_purchases"])("the %s book of the month, back to Muaji (#353)", async (kind) => {
    const url = await redirectedTo(form({ kind, back: "/month" }));
    expect(url).toBe("/month?pdf=job-1");
    expect(rpc).toHaveBeenCalledWith("request_export_pdf", { p_company_id: "company-a", p_kind: kind, p_target_id: ID });
  });

  it.each(["/business-reports/official", "/reports/official"])("the annual statements, back to %s (#238)", async (back) => {
    expect(await redirectedTo(form({ kind: "annual_pack", back }))).toBe(`${back}?pdf=job-1`);
    expect(rpc).toHaveBeenCalledWith("request_export_pdf", { p_company_id: "company-a", p_kind: "annual_pack", p_target_id: ID });
  });

  it("back to reports", async () => {
    const url = await redirectedTo(form({ back: "/reports" }));
    expect(url).toBe("/reports?pdf=job-1");
  });

  it.each([undefined, "https://evil.test/x", "//evil.test", "/admin", "/reports/extra", "/month/official", "/reports/official/x", "/sales/not-a-uuid", "/business-reports?x=1"])("never goes back to %j ...", async (back) => {
    const input = form();
    if (back === undefined) input.delete("back");
    else input.set("back", back);
    const url = await redirectedTo(input);
    expect(url).toBe("/business-reports");
    expect(resolveCompany).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each<Record<string, string>>([
    { kind: "html" },
    { kind: "" },
    { target: "not-a-uuid" },
    { target: "AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE" },
    { target: `${ID}x` },
  ])("bad inputs redirect to failed", async (bad) => {
    const url = await redirectedTo(form(bad));
    expect(url).toBe("/business-reports?pdf=failed");
    expect(resolveCompany).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("missing kind and target redirect to failed", async () => {
    const input = form();
    input.delete("kind");
    const url1 = await redirectedTo(input);
    expect(url1).toBe("/business-reports?pdf=failed");
    input.delete("target");
    const url2 = await redirectedTo(input);
    expect(url2).toBe("/business-reports?pdf=failed");
  });

  it("signed out redirects to sign-in", async () => {
    vi.mocked(resolveCompany).mockResolvedValue({ status: "signedOut" } as never);
    const url = await redirectedTo(form());
    expect(url).toBe("/kycu");
    expect(rpc).not.toHaveBeenCalled();
    expect(after).not.toHaveBeenCalled();
  });

  it("no company redirects to failed", async () => {
    vi.mocked(resolveCompany).mockResolvedValue({ status: "noCompany" } as never);
    const url = await redirectedTo(form());
    expect(url).toBe("/business-reports?pdf=failed");
    expect(after).not.toHaveBeenCalled();
  });

  it("database errors lead to failed and no after", async () => {
    const cases = [
      { data: null, error: { message: "KX006" } },
      { data: null, error: null },
      { data: 42, error: null },
    ];
    for (const { data, error } of cases) {
      rpc.mockResolvedValue({ data, error });
      const url = await redirectedTo(form());
      expect(url).toBe("/business-reports?pdf=failed");
    }
    expect(after).not.toHaveBeenCalled();
  });

  it("unexpected error logs and redirects to failed", async () => {
    rpc.mockRejectedValue(new TypeError("secret detail"));
    const url = await redirectedTo(form());
    expect(url).toBe("/business-reports?pdf=failed");
    expect(console.error).toHaveBeenCalledWith("PDF request failed", "TypeError");
    expect(after).not.toHaveBeenCalled();
  });
});
