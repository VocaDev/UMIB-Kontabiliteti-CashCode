import { describe, expect, it, vi } from "vitest";

// GET /api/documents/<id> (#181): the file comes from this site, read as the user; row security
// decides, so another company's document is "not found" like a missing one.
vi.mock("next/navigation", () => ({ unstable_rethrow: vi.fn() }));
vi.mock("../../lib/supabase/server", () => ({ createClient: vi.fn() }));
const { documentFile } = await import("./file");

const DOC = "22222222-2222-4222-8222-222222222222";
const COMPANY = "11111111-1111-4111-8111-111111111111";

function fake({ user = true, row = true, file = true } = {}) {
  const download = vi.fn(async () => (file ? { data: new Blob(["%PDF-1.4"]), error: null } : { data: null, error: { message: "not found" } }));
  const chain = {
    select: () => chain,
    eq: () => chain,
    maybeSingle: async () => ({ data: row ? { id: DOC, company_id: COMPANY, mime_type: "application/pdf" } : null, error: null }),
  };
  const db = {
    auth: { getUser: async () => ({ data: { user: user ? { id: "u1" } : null } }) },
    from: () => chain,
    storage: { from: () => ({ download }) },
  };
  return { client: async () => db as never, download };
}

describe("documentFile", () => {
  it("serves the file inline with its stored type, never cached", async () => {
    const { client, download } = fake();
    const response = await documentFile(DOC, { client });
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("application/pdf");
    expect(response.headers.get("Content-Disposition")).toBe("inline");
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(await response.text()).toBe("%PDF-1.4");
    expect(download).toHaveBeenCalledWith(`${COMPANY}/${DOC}`);
  });

  it("is 401 signed out, and 404 for a bad id, a document the user can't see, or a missing file", async () => {
    expect((await documentFile(DOC, fake({ user: false }))).status).toBe(401);
    expect((await documentFile("../etc", fake())).status).toBe(404);
    expect((await documentFile(DOC, fake({ row: false }))).status).toBe(404);
    expect((await documentFile(DOC, fake({ file: false }))).status).toBe(404);
  });
});
