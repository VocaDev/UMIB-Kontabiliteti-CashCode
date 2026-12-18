// The reads of the platform admin pages. Who gets rows is the database's decision and is tested in
// supabase/tests/database/platform_admin.test.sql; here: what is asked, the paging, and the guard.
import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

const getBusinessSession = vi.fn();
vi.mock("../tenancy/queries", () => ({ getBusinessSession }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`redirect:${to}`); } }));

const { PAGE_SIZE, getAiUsage, getPlatformCounts, isPlatformAdmin, listCompanies, listJobs, listUsers, requirePlatformAdmin } = await import("./queries");

type Call = { path: string; query: URLSearchParams; body: unknown };
/** A client whose requests are answered here, so the test sees what the database would be asked. */
function stub(answer: (call: Call) => Response) {
  const calls: Call[] = [];
  const db = createClient("https://test.kontix.invalid", "test-key", {
    global: {
      fetch: async (input, init) => {
        const url = new URL(String(input));
        const call = { path: url.pathname.replace("/rest/v1/", ""), query: url.searchParams, body: init?.body ? JSON.parse(String(init.body)) : null };
        calls.push(call);
        return answer(call);
      },
    },
  });
  return { db, calls };
}
const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `row-${i}` }));

beforeEach(() => getBusinessSession.mockReset());

describe("the lists", () => {
  it("asks for one row more than the page, so it knows when another page follows", async () => {
    const full = stub(() => Response.json(rows(PAGE_SIZE + 1)));
    expect(await listUsers(full.db, { search: "arta", page: 3 })).toEqual({ rows: rows(PAGE_SIZE), more: true });
    expect(full.calls).toMatchObject([{ path: "rpc/admin_users", body: { p_search: "arta", p_limit: PAGE_SIZE + 1, p_offset: 2 * PAGE_SIZE } }]);

    const last = stub(() => Response.json(rows(PAGE_SIZE)));
    expect(await listCompanies(last.db, { search: "", page: 1 })).toEqual({ rows: rows(PAGE_SIZE), more: false });
    expect(last.calls).toMatchObject([{ path: "rpc/admin_companies", body: { p_search: null, p_offset: 0 } }]);
  });

  it("passes the job filters on", async () => {
    const { db, calls } = stub(() => Response.json([]));
    expect(await listJobs(db, { status: "failed", type: null, page: 1 })).toEqual({ rows: [], more: false });
    expect(calls).toMatchObject([{ path: "rpc/admin_jobs", body: { p_status: "failed", p_type: null } }]);
  });

  it("fails instead of showing an empty list when the database can't answer", async () => {
    const { db } = stub(() => Response.json({ code: "42501", message: "permission denied" }, { status: 403 }));
    await expect(listUsers(db, { search: "", page: 1 })).rejects.toMatchObject({ code: "42501" });
    await expect(getAiUsage(db, { month: "2026-12", page: 1 })).rejects.toMatchObject({ code: "42501" });
  });
});

describe("getAiUsage", () => {
  it("totals the whole month, past the Data API's row limit, and gives one page of it", async () => {
    const all = Array.from({ length: 620 }, (_, i) => ({ day: "2026-11-30", company_id: `c-${i % 40}`, company_name: "Furra", calls: 2 }));
    const { db, calls } = stub(({ query }) => {
      const offset = Number(query.get("offset"));
      return Response.json(all.slice(offset, offset + Number(query.get("limit"))));
    });
    const usage = await getAiUsage(db, { month: "2026-11", page: 25 });
    expect(usage).toEqual({ total: 1240, companies: 40, rows: all.slice(600), more: false });
    expect(calls).toHaveLength(2);
    expect(calls[0]).toMatchObject({ path: "rpc/admin_ai_usage", body: { p_from: "2026-11-01", p_to: "2026-11-30" } });
    expect((await getAiUsage(db, { month: "2026-11", page: 1 })).more).toBe(true);
  });
});

describe("who is the platform admin", () => {
  const signedIn = (answer: unknown, status = 200) => {
    const { db, calls } = stub(() => Response.json(answer, { status }));
    getBusinessSession.mockResolvedValue({ db, user: { id: "user-1" } });
    return { db, calls };
  };

  it("asks the database and lets the platform admin in", async () => {
    const { db, calls } = signedIn(true);
    expect(await isPlatformAdmin()).toBe(true);
    expect(await requirePlatformAdmin()).toBe(db);
    expect(calls[0].path).toBe("rpc/is_platform_admin");
  });

  it("sends anyone else, and nobody signed in, to the user's own home", async () => {
    signedIn(false);
    await expect(requirePlatformAdmin()).rejects.toThrow("redirect:/auth/home");
    getBusinessSession.mockResolvedValue(null);
    expect(await isPlatformAdmin()).toBe(false);
    await expect(requirePlatformAdmin()).rejects.toThrow("redirect:/auth/home");
  });

  it("doesn't let anyone in when the check fails", async () => {
    signedIn({ message: "unavailable" }, 500);
    await expect(requirePlatformAdmin()).rejects.toMatchObject({ message: "unavailable" });
  });
});

describe("getPlatformCounts", () => {
  const counts = (answer: (path: string) => Response) => getBusinessSession.mockResolvedValue({ db: stub(({ path }) => answer(path)).db });

  it("gives the real counts of users and companies", async () => {
    counts((path) => new Response(null, { headers: { "content-range": path === "profiles" ? "*/12" : "*/7" } }));
    expect(await getPlatformCounts()).toEqual({ users: 12, companies: 7 });
  });

  it("gives none when one of them can't be read", async () => {
    counts((path) => (path === "profiles" ? new Response(null, { headers: { "content-range": "*/12" } }) : new Response(null, { status: 403 })));
    expect(await getPlatformCounts()).toBeNull();
  });
});
