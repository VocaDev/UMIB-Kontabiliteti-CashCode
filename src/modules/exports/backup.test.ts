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

const { downloadBackup, getBackupJob } = await import("./backup");
const { requestBackup } = await import("./backup-actions");

const JOB = "0b0c0d0e-0000-4000-8000-000000000128";
const company = { id: "company-a", name: "Furra A", nui: null, color: null, vat_registered: true };

type Handler = (url: URL, init?: RequestInit) => Response | Promise<Response>;
function ready(handler: Handler, role = "admin") {
  const fetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => handler(new URL(String(url)), init));
  const db = createClient("https://test.kontix.invalid", "test-key", { global: { fetch } });
  return { context: { status: "ready", db, company, role, memberships: [] }, fetch };
}

async function redirectedTo(work: Promise<void>): Promise<string> {
  try {
    await work;
  } catch (error) {
    return (error as { url: string }).url;
  }
  throw new Error("no redirect");
}

beforeEach(() => {
  resolveCompany.mockReset();
  after.mockClear();
});

it("reads only a backup job of the open company, and nothing for a bad id", async () => {
  const { context, fetch } = ready((url) => {
    expect(url.searchParams.get("company_id")).toBe("eq.company-a");
    expect(url.searchParams.get("type")).toBe("eq.export_backup");
    return Response.json({ id: JOB, status: "running", created_at: "2026-11-26T18:00:00Z" });
  });
  expect(await getBackupJob(context as never, JOB)).toMatchObject({ status: "running" });
  expect(await getBackupJob(context as never, "../x")).toBeNull();
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("sends the admin to a 60-second signed link of a done backup", async () => {
  const { context } = ready((url, init) => {
    if (url.pathname === "/rest/v1/jobs") return Response.json({ id: JOB, status: "done", created_at: "2026-11-26T18:00:00Z" });
    expect(url.pathname).toBe(`/storage/v1/object/sign/backups/company-a/${JOB}`);
    expect(JSON.parse(String(init?.body))).toEqual({ expiresIn: 60 });
    return Response.json({ signedURL: `/object/sign/backups/company-a/${JOB}?token=t` });
  });
  resolveCompany.mockResolvedValue(context);
  const response = await downloadBackup(JOB);
  expect(response.status).toBe(303);
  expect(response.headers.get("location")).toContain("download=kontix-backup-2026-11-26.zip");
});

it("gives no link to anyone but the admin, and none for a backup still being made", async () => {
  resolveCompany.mockResolvedValue({ status: "signedOut" });
  expect((await downloadBackup(JOB)).status).toBe(401);
  for (const role of ["accountant", "owner"]) {
    const { context, fetch } = ready(() => Response.json({ id: JOB, status: "done", created_at: "2026-11-26" }), role);
    resolveCompany.mockResolvedValue(context);
    expect((await downloadBackup(JOB)).status).toBe(404);
    expect(fetch).not.toHaveBeenCalled();
  }
  const running = ready(() => Response.json({ id: JOB, status: "running", created_at: "2026-11-26" }));
  resolveCompany.mockResolvedValue(running.context);
  expect((await downloadBackup(JOB)).status).toBe(404);
  expect(running.fetch).toHaveBeenCalledTimes(1);
});

it("queues the backup of the open company as the user and wakes the worker", async () => {
  const { context } = ready(async (url, init) => {
    expect(url.pathname).toBe("/rest/v1/rpc/request_backup");
    expect(JSON.parse(String(init?.body))).toEqual({ p_company_id: "company-a" });
    return Response.json(JOB);
  });
  resolveCompany.mockResolvedValue(context);
  expect(await redirectedTo(requestBackup())).toBe(`/accountant?backup=${JOB}`);
  after.mock.calls[0][0]();
  expect(wakeWorker).toHaveBeenCalledTimes(1);
});

it("says failed when the database refuses (not the admin), and sends a signed-out user to sign in", async () => {
  const { context } = ready(() => Response.json({ code: "P0001", message: "KX006" }, { status: 400 }), "accountant");
  resolveCompany.mockResolvedValue(context);
  expect(await redirectedTo(requestBackup())).toBe("/accountant?backup=failed");
  expect(after).not.toHaveBeenCalled();
  resolveCompany.mockResolvedValue({ status: "signedOut" });
  expect(await redirectedTo(requestBackup())).toBe("/kycu");
});
