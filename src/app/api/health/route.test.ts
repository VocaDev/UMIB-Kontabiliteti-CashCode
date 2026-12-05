import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";

describe("GET /api/health", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://db.kontix.invalid/");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "publishable-test-key");
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it("answers 200 when the database answers", async () => {
    fetchMock.mockResolvedValue(Response.json([]));
    const response = await GET();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(fetchMock.mock.calls[0][0]).toBe("https://db.kontix.invalid/rest/v1/companies?select=id&limit=1");
  });

  it("answers 503 when the database is down", async () => {
    fetchMock.mockResolvedValue(new Response("{}", { status: 503 }));
    expect((await GET()).status).toBe(503);
  });

  it("answers 503 when the database cannot be reached, without leaking the error", async () => {
    fetchMock.mockRejectedValue(new TypeError("connect ECONNREFUSED db.kontix.invalid:443"));
    const response = await GET();
    expect(response.status).toBe(503);
    expect(JSON.stringify(await response.json())).not.toContain("ECONNREFUSED");
  });

  it("answers 503 when the app is not configured", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    expect((await GET()).status).toBe(503);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
