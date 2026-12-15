import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthSessionMissingError, createClient as clientForApi } from "@supabase/supabase-js";
import { createClient } from "../../lib/supabase/server";
import { cookies } from "next/headers";
import { resolveCompany } from "./queries";

vi.mock("next/headers", () => ({ cookies: vi.fn() }));
// These tests are about own business; freelance selection is in pick.test.ts.
vi.mock("../../components/shell/preferences", () => ({
  BUSINESS_COMPANY_COOKIE: "kontix-business-company", CLIENT_COOKIE: "kontix-client", MODE_COOKIE: "kontix-mode", parseMode: () => "business",
}));
vi.mock("../../lib/supabase/server", () => ({ createClient: vi.fn() }));

const url = "https://test.kontix.invalid";
const member = { role: "owner", company: { id: "company-id", name: "Company", nui: null, color: null, vat_registered: true } };

function stubApi(user: string | null, status = 200, response: unknown = [member]) {
  const fetch = vi.fn(async () => Response.json(response, { status }));
  const client = clientForApi(url, "test-key", { global: { fetch } });
  vi.spyOn(client.auth, "getUser").mockResolvedValue(user
    ? { data: { user: { id: user, app_metadata: {}, user_metadata: {}, aud: "authenticated", created_at: "" } }, error: null }
    : { data: { user: null }, error: new AuthSessionMissingError() });
  vi.mocked(createClient).mockResolvedValue(client);
  return fetch;
}

function selectCompany(id?: string) {
  vi.mocked(cookies).mockResolvedValue({ get: () => id ? { value: id } : undefined } as Awaited<ReturnType<typeof cookies>>);
}

describe("resolveCompany", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", url);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "test-key");
    selectCompany(undefined);
  });
  afterEach(() => vi.unstubAllEnvs());

  it("uses the verified user's membership and preserves the read-only role", async () => {
    const fetch = stubApi("signed-in-user");
    expect(await resolveCompany()).toMatchObject({ status: "ready", ...member });
    const request = new URL(String((fetch.mock.calls as unknown[][])[0][0]));
    expect(request.pathname).toBe("/rest/v1/company_members");
    expect(request.searchParams.get("user_id")).toBe("eq.signed-in-user");
  });

  it("honors a company choice only when the user has a membership", async () => {
    const other = { ...member, company: { ...member.company, id: "second-member-company" } };
    stubApi("signed-in-user", 200, [member, other]);
    selectCompany(other.company.id);
    expect(await resolveCompany()).toMatchObject({ status: "ready", company: other.company });
    selectCompany("outside-membership");
    expect(await resolveCompany()).toMatchObject({ status: "ready", company: member.company });
  });


  it.each(["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"])("fails the read if %s is missing", async (name) => {
    vi.stubEnv(name, undefined);
    vi.mocked(createClient).mockClear();
    await expect(resolveCompany()).rejects.toThrow("Supabase server configuration is missing");
    expect(createClient).not.toHaveBeenCalled();
  });

  it("avoids database reads when signed out", async () => {
    const fetch = stubApi(null);
    expect(await resolveCompany()).toEqual({ status: "signedOut" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("distinguishes a missing membership from an unsuccessful read", async () => {
    stubApi("new-user", 200, []);
    expect(await resolveCompany()).toEqual({ status: "noCompany" });
    stubApi("new-user", 403, { code: "42501", message: "permission denied" });
    await expect(resolveCompany()).rejects.toMatchObject({ code: "42501" });
  });
});
