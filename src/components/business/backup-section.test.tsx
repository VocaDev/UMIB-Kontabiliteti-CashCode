// "Kopja e plotë e kompanisë" (#128): what the section shows, and that a database error is shown, not hidden.
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import sq from "../../messages/sq.json";

const resolveCompany = vi.fn();
const getBackupJob = vi.fn();
vi.mock("@/modules/tenancy/queries", () => ({ resolveCompany }));
vi.mock("@/modules/exports/backup", () => ({ getBackupJob }));
vi.mock("@/modules/exports/backup-actions", () => ({ requestBackup: vi.fn() }));
vi.mock("@/components/ui", () => import("../ui"));
vi.mock("next/navigation", () => ({
  // As Next does it: its own control errors (redirect, dynamic rendering) are thrown on.
  unstable_rethrow: (error: unknown) => { if (error instanceof Error && error.message === "NEXT_REDIRECT") throw error; },
}));

const { BackupSection } = await import("./backup");
const t = (key: keyof typeof sq) => sq[key];
const JOB = "0b000000-0000-0000-0000-000000000001";
const draw = async (jobId?: string) => renderToStaticMarkup(await BackupSection({ jobId, t: t as never }));
const ready = (role: string) => ({ status: "ready", role, company: { id: "c1" }, db: {} });

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("BackupSection", () => {
  it("gives the admin the button and the link of a done backup", async () => {
    resolveCompany.mockResolvedValue(ready("admin"));
    getBackupJob.mockResolvedValue({ id: JOB, status: "done", created_at: "2026-11-29" });
    const html = await draw(JOB);
    expect(html).toContain(sq["backup.make"]);
    expect(html).toContain(`href="/api/export/backup/${JOB}"`);
  });

  it("tells the accountant that only the admin can make one, without reading any job", async () => {
    resolveCompany.mockResolvedValue(ready("accountant"));
    expect(await draw(JOB)).toContain(sq["backup.adminOnly"]);
    expect(getBackupJob).not.toHaveBeenCalled();
  });

  it("shows nothing to someone without a company", async () => {
    resolveCompany.mockResolvedValue({ status: "noCompany" });
    expect(await draw()).toBe("");
  });

  it.each([
    ["the company can't be read", () => resolveCompany.mockRejectedValue(Object.assign(new Error("db"), { code: "PGRST301" }))],
    ["the job can't be read", () => { resolveCompany.mockResolvedValue(ready("admin")); getBackupJob.mockRejectedValue(new Error("db")); }],
  ])("says so when %s, instead of hiding the section", async (_name, setup) => {
    setup();
    const html = await draw(JOB);
    expect(html).toContain(sq["backup.title"]);
    expect(html).toContain(`role="alert"`);
    expect(html).toContain(sq["data.error"]);
  });

  it("lets a redirect from Next through", async () => {
    resolveCompany.mockRejectedValue(new Error("NEXT_REDIRECT"));
    await expect(draw()).rejects.toThrow("NEXT_REDIRECT");
  });
});
