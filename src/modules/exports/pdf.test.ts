import { createClient } from "@supabase/supabase-js";
import { beforeEach, expect, it, vi } from "vitest";

const resolveCompany = vi.fn();
vi.mock("../tenancy/queries", () => ({ resolveCompany: () => resolveCompany() }));
const redirect = vi.fn((url: string) => { throw Object.assign(new Error("NEXT_REDIRECT"), { url }); });
vi.mock("next/navigation", () => ({ redirect: (url: string) => redirect(url), unstable_rethrow: () => {} }));
const after = vi.fn();
vi.mock("next/server", () => ({ after: (task: () => void) => after(task) }));
const wakeWorker = vi.fn();
vi.mock("../ai/wake", () => ({ wakeWorker: () => wakeWorker() }));

const { downloadPdf, getPdfJob } = await import("./pdf");
const { requestPdf } = await import("./pdf-actions");

const JOB = "0b0c0d0e-0000-4000-8000-000000000001";
const PERIOD = "0b0c0d0e-0000-4000-8000-0000000000aa";
const company = { id: "company-a", name: "Furra A", nui: null, color: null, vat_registered: true };

type Handler = (url: URL, init?: RequestInit) => Response | Promise<Response>;
function ready(handler: Handler) {
  const fetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => handler(new URL(String(url)), init));
  const db = createClient("https://test.kontix.invalid", "test-key", { global: { fetch } });
  return { context: { status: "ready", db, company, role: "owner", memberships: [] }, fetch };
}

beforeEach(() => {
  resolveCompany.mockReset();
  redirect.mockClear();
  after.mockClear();
});

it("reads only an export job of the open company, and nothing for a bad id", async () => {
  const { context, fetch } = ready((url) => {
    expect(url.pathname).toBe("/rest/v1/jobs");
    expect(url.searchParams.get("id")).toBe(`eq.${JOB}`);
    expect(url.searchParams.get("company_id")).toBe("eq.company-a");
    expect(url.searchParams.get("type")).toBe("eq.export_pdf");
    return Response.json({ id: JOB, status: "queued", export_kind: "reports", target_id: PERIOD });
  });
  expect(await getPdfJob(context as never, JOB)).toMatchObject({ status: "queued" });
  expect(await getPdfJob(context as never, "1; drop table jobs")).toBeNull();
  expect(fetch).toHaveBeenCalledTimes(1);
});

it.each([["reports", "raportet-2026-12"], ["vat_sales", "libri-i-shitjeve-2026-12"], ["vat_purchases", "libri-i-blerjeve-2026-12"],
  ["annual_pack", "pasqyrat-vjetore-2026"]])(
  "sends a done PDF (%s) to a 60-second signed link named after its month or year", async (kind, file) => {
  const { context } = ready((url, init) => {
    if (url.pathname === "/rest/v1/jobs") return Response.json({ id: JOB, status: "done", export_kind: kind, target_id: PERIOD });
    if (url.pathname === "/rest/v1/periods") return Response.json({ year: 2026, month: 12 });
    expect(url.pathname).toBe(`/storage/v1/object/sign/exports/company-a/${JOB}`);
    expect(JSON.parse(String(init?.body))).toEqual({ expiresIn: 60 });
    return Response.json({ signedURL: `/object/sign/exports/company-a/${JOB}?token=t` });
  });
  resolveCompany.mockResolvedValue(context);
  const response = await downloadPdf(JOB);
  expect(response.status).toBe(303);
  expect(response.headers.get("location")).toContain(`/storage/v1/object/sign/exports/company-a/${JOB}?token=t`);
  expect(response.headers.get("location")).toContain(`download=${file}.pdf`);
});

it("gives no link to a signed-out user, another company's job or one still being made", async () => {
  resolveCompany.mockResolvedValue({ status: "signedOut" });
  expect((await downloadPdf(JOB)).status).toBe(401);
  const { context, fetch } = ready(() => Response.json(null));  // RLS: another company's job reads as none
  resolveCompany.mockResolvedValue(context);
  expect((await downloadPdf(JOB)).status).toBe(404);
  const running = ready(() => Response.json({ id: JOB, status: "running", export_kind: "invoice", target_id: PERIOD }));
  resolveCompany.mockResolvedValue(running.context);
  expect((await downloadPdf(JOB)).status).toBe(404);
  expect(running.fetch).toHaveBeenCalledTimes(1);  // no signed link was asked for
  expect(fetch).toHaveBeenCalledTimes(1);
});

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

async function redirectedTo(work: Promise<void>): Promise<string> {
  try {
    await work;
  } catch (error) {
    return (error as { url: string }).url;
  }
  throw new Error("no redirect");
}

it.each(["/business-reports", "/reports"])("queues reports and returns to %s", async (back) => {
  const { context } = ready(async (url, init) => {
    expect(url.pathname).toBe("/rest/v1/rpc/request_export_pdf");
    expect(JSON.parse(String(init?.body))).toEqual({ p_company_id: "company-a", p_kind: "reports", p_target_id: PERIOD });
    return Response.json(JOB);
  });
  resolveCompany.mockResolvedValue(context);
  wakeWorker.mockClear();
  expect(await redirectedTo(requestPdf(form({ kind: "reports", target: PERIOD, back }))))
    .toBe(`${back}?pdf=${JOB}`);
  expect(after).toHaveBeenCalledTimes(1);
  after.mock.calls[0][0]();
  expect(wakeWorker).toHaveBeenCalledTimes(1);
});

it("says failed when the database refuses, and never sends the user to another site", async () => {
  const { context } = ready(() => Response.json({ code: "P0001", message: "KX006" }, { status: 400 }));
  resolveCompany.mockResolvedValue(context);
  const partner = `/sales/${PERIOD}`;
  expect(await redirectedTo(requestPdf(form({ kind: "invoice", target: JOB, back: partner })))).toBe(`${partner}?pdf=failed`);
  expect(await redirectedTo(requestPdf(form({ kind: "invoice", target: "x", back: partner })))).toBe(`${partner}?pdf=failed`);
  expect(await redirectedTo(requestPdf(form({ kind: "reports", target: PERIOD, back: "https://evil.example" }))))
    .toBe("/business-reports");
  expect(await redirectedTo(requestPdf(form({ kind: "reports", target: PERIOD, back: "/reports/x" })))).toBe("/business-reports");
  expect(await redirectedTo(requestPdf(form({ kind: "reports", target: PERIOD, back: "/reports?tab=trial" })))).toBe("/business-reports");
  expect(after).not.toHaveBeenCalled();
  resolveCompany.mockResolvedValue({ status: "signedOut" });
  expect(await redirectedTo(requestPdf(form({ kind: "reports", target: PERIOD, back: "/business-reports" })))).toBe("/kycu");
});
