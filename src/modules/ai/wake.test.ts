import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { wakeWorker } from "./wake";

describe("wakeWorker", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("AI_SERVICE_URL", "https://worker.example.com/");
    vi.stubEnv("AI_SERVICE_TOKEN", "test-token");
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    fetchMock.mockReset();
  });

  it("posts /wake with the bearer token and a timeout", async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 202 });
    await wakeWorker();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://worker.example.com/wake");
    expect(init.method).toBe("POST");
    expect(init.headers.Authorization).toBe("Bearer test-token");
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("does nothing without its settings", async () => {
    vi.stubEnv("AI_SERVICE_URL", "");
    await wakeWorker();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("never throws, and never logs the token", async () => {
    fetchMock.mockRejectedValue(new TypeError("connect ECONNREFUSED https://worker.example.com test-token"));
    await expect(wakeWorker()).resolves.toBeUndefined();
    fetchMock.mockResolvedValue({ ok: false, status: 401 });
    await expect(wakeWorker()).resolves.toBeUndefined();
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("test-token");
  });
});
