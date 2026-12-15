// "Provo përsëri" with a fake session and database. Who may retry and what it changes is tested in
// supabase/tests/database/platform_admin.test.sql.
import { beforeEach, expect, it, vi } from "vitest";

const JOB = "7b0000a0-0000-0000-0000-000000000001";
let signedIn = true;
const rpc = vi.fn(async (): Promise<{ error: { message: string } | null }> => ({ error: null }));
const revalidatePath = vi.fn();
const after = vi.fn();
vi.mock("../../lib/supabase/server", () => ({
  createClient: async () => ({ rpc, auth: { getUser: async () => ({ data: { user: signedIn ? { id: "user-1" } : null } }) } }),
}));
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("next/server", () => ({ after }));

const { retryJob } = await import("./actions");

beforeEach(() => {
  signedIn = true;
  vi.clearAllMocks();
});

it("puts the job back in the queue, wakes the worker and reads the page again", async () => {
  expect(await retryJob(JOB)).toEqual({ ok: true, data: null });
  expect(rpc).toHaveBeenCalledExactlyOnceWith("admin_retry_job", { p_job_id: JOB });
  expect(after).toHaveBeenCalledOnce();
  expect(revalidatePath).toHaveBeenCalledWith("/background-jobs");
});

it("refuses a bad id or a signed-out user before the database", async () => {
  for (const bad of ["1", null, { id: JOB }]) expect(await retryJob(bad)).toEqual({ ok: false, code: "invalid" });
  signedIn = false;
  expect(await retryJob(JOB)).toEqual({ ok: false, code: "signedOut" });
  expect(rpc).not.toHaveBeenCalled();
});

it.each([["KX006", "notAllowed"], ["KX010", "notFailed"], ["connection reset", "failed"]])("maps %s to %s and wakes nothing", async (message, code) => {
  rpc.mockResolvedValueOnce({ error: { message } });
  expect(await retryJob(JOB)).toEqual({ ok: false, code });
  expect(after).not.toHaveBeenCalled();
  expect(revalidatePath).not.toHaveBeenCalled();
});

it("answers failed when the database can't be reached", async () => {
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});
  rpc.mockRejectedValueOnce(new Error("boom"));
  expect(await retryJob(JOB)).toEqual({ ok: false, code: "failed" });
  expect(logged).toHaveBeenCalledWith("job retry failed", "Error");
  logged.mockRestore();
});
