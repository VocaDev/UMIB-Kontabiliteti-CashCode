import { beforeEach, describe, expect, it, vi } from "vitest";
import { after } from "next/server";
import { wakeWorker } from "../ai/wake";
import { resolveCompany } from "../tenancy/queries";
import { requestBackup } from "./backup-actions";

vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT ${url}`);
  }),
}));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("../ai/wake", () => ({ wakeWorker: vi.fn() }));
vi.mock("../tenancy/queries", () => ({ resolveCompany: vi.fn() }));

const rpc = vi.fn();

function signIn() {
  vi.mocked(resolveCompany).mockResolvedValue({
    status: "ready", db: { rpc }, company: { id: "company-a" }, role: "admin", memberships: [],
  } as never);
}

/** Runs the action and returns the address it redirected to. */
async function redirectedTo(): Promise<string> {
  try {
    await requestBackup();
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

describe("requestBackup", () => {
  it("happy path redirects to the job id and calls rpc", async () => {
    const url = await redirectedTo();
    expect(url).toBe("/accountant?backup=job-1");
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("request_backup", { p_company_id: "company-a" });
  });

  it("refuses an accountant even if the RPC would return a job", async () => {
    vi.mocked(resolveCompany).mockResolvedValue({ status: "ready", db: { rpc }, role: "accountant", company: { id: "company-a" } } as never);
    expect(await redirectedTo()).toBe("/accountant?backup=failed");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("wakes worker after response, not before", async () => {
    await redirectedTo();
    expect(vi.mocked(after)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(wakeWorker)).not.toHaveBeenCalled();
    const callback = vi.mocked(after).mock.calls[0][0] as () => void;
    callback();
    expect(vi.mocked(wakeWorker)).toHaveBeenCalledTimes(1);
  });

  it("redirects to sign-in if signed out", async () => {
    vi.mocked(resolveCompany).mockResolvedValue({ status: "signedOut" });
    const url = await redirectedTo();
    expect(url).toBe("/kycu");
    expect(rpc).not.toHaveBeenCalled();
    expect(vi.mocked(after)).not.toHaveBeenCalled();
  });

  it("redirects to failed if no company", async () => {
    vi.mocked(resolveCompany).mockResolvedValue({ status: "noCompany" });
    const url = await redirectedTo();
    expect(url).toBe("/accountant?backup=failed");
    expect(rpc).not.toHaveBeenCalled();
    expect(vi.mocked(after)).not.toHaveBeenCalled();
  });

  it("redirects to failed if database error KX006", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "KX006" } });
    const url = await redirectedTo();
    expect(url).toBe("/accountant?backup=failed");
    expect(vi.mocked(after)).not.toHaveBeenCalled();
  });

  it("redirects to failed for non-job id answers", async () => {
    const values: unknown[] = [null, undefined, 42, { id: "job-1" }];
    for (const val of values) {
      rpc.mockResolvedValue({ data: val, error: null });
      const url = await redirectedTo();
      expect(url).toBe("/accountant?backup=failed");
    }
    expect(vi.mocked(after)).not.toHaveBeenCalled();
  });

  it("redirects to failed and logs TypeError on unexpected error", async () => {
    rpc.mockRejectedValue(new TypeError("secret detail"));
    const url = await redirectedTo();
    expect(url).toBe("/accountant?backup=failed");
    expect(console.error).toHaveBeenCalledWith("Backup request failed", "TypeError");
    expect(vi.mocked(after)).not.toHaveBeenCalled();
  });

  it("redirects to failed and logs unknown for non-Error rejection", async () => {
    rpc.mockRejectedValue("just a string");
    const url = await redirectedTo();
    expect(url).toBe("/accountant?backup=failed");
    expect(console.error).toHaveBeenCalledWith("Backup request failed", "unknown");
    expect(vi.mocked(after)).not.toHaveBeenCalled();
  });
});
