import { createClient } from "@supabase/supabase-js";
import { expect, it } from "vitest";
import type { AccountingPeriod } from "./calendar";
import { getReopenState } from "./reopen";

const month = (m: number, status: AccountingPeriod["status"]): AccountingPeriod => ({ id: `m${m}`, year: 2026, month: m, status });
const company = { id: "company-a", name: "Furra A", nui: null, color: null, vat_registered: true };
const REQUEST = { id: "r1", reason: "Mungon një faturë" };

/** The state for a user, given who sealed the month, that person's role now, and the waiting request. */
function state({ role = "admin", userId = "genti", sealedBy = "genti", sealerRole = null, request = null, status = "sealed", periods, closed = false }: {
  role?: "admin" | "accountant" | "owner"; userId?: string; sealedBy?: string | null; sealerRole?: string | null;
  request?: typeof REQUEST | null; status?: AccountingPeriod["status"]; periods?: AccountingPeriod[]; closed?: boolean;
}) {
  const db = createClient("https://test.kontix.invalid", "test-key", { global: { fetch: async (url) => {
    const { pathname, searchParams } = new URL(String(url));
    expect(searchParams.get("company_id")).toBe("eq.company-a");
    if (pathname.endsWith("/periods")) return Response.json({ sealed_by: sealedBy });
    if (pathname.endsWith("/period_reopen_requests")) return Response.json(request ? [request] : []);
    if (pathname.endsWith("/fiscal_years")) {
      expect(searchParams.get("year")).toBe("eq.2026");
      return Response.json(closed ? [{ year: 2026 }] : []);
    }
    expect(searchParams.get("user_id")).toBe(`eq.${sealedBy}`);
    return Response.json(sealerRole ? [{ role: sealerRole }] : []);
  } } });
  const period = month(2, status);
  return getReopenState({ db, company, period, periods: periods ?? [month(1, "sealed"), period, month(3, "open")], role, userId });
}

it("lets the admin reopen alone when an admin sealed the month or the accountant has left", async () => {
  const alone = { kind: "admin", needsApproval: false, laterSealed: null };
  expect(await state({})).toEqual(alone);
  expect(await state({ sealedBy: null })).toEqual(alone);
  expect(await state({ sealedBy: "other-admin", sealerRole: "admin" })).toEqual(alone);
  expect(await state({ sealedBy: "accountant", sealerRole: null, request: REQUEST })).toEqual(alone);
});

it("asks the accountant who sealed the month while he is a member", async () => {
  const sealed = { sealedBy: "accountant", sealerRole: "accountant" };
  expect(await state(sealed)).toEqual({ kind: "admin", needsApproval: true, laterSealed: null });
  expect(await state({ ...sealed, request: REQUEST })).toEqual({ kind: "waiting", reason: REQUEST.reason });
});

it("shows the approval only to the accountant who sealed the month, and only with a request", async () => {
  const accountant = { role: "accountant", userId: "accountant", sealedBy: "accountant" } as const;
  expect(await state({ ...accountant, request: REQUEST })).toEqual({ kind: "approve", requestId: "r1", reason: REQUEST.reason });
  expect(await state(accountant)).toEqual({ kind: "hidden" });
  expect(await state({ ...accountant, userId: "another", request: REQUEST })).toEqual({ kind: "hidden" });
});

it("hides it from the owner and on an open month", async () => {
  expect(await state({ role: "owner", request: REQUEST })).toEqual({ kind: "hidden" });
  expect(await state({ status: "open" })).toEqual({ kind: "hidden" });
});

it("names the last sealed month when it is a later one", async () => {
  const periods = [month(4, "sealed"), month(3, "sealed"), month(2, "sealed"), month(1, "sealed")];
  expect(await state({ periods })).toEqual({ kind: "admin", needsApproval: false, laterSealed: month(4, "sealed") });
});

it("says that a closed year's months never open again, instead of a button that would be refused (KX025)", async () => {
  expect(await state({ closed: true })).toEqual({ kind: "yearClosed" });
  expect(await state({ closed: true, role: "accountant", userId: "accountant", sealedBy: "accountant" })).toEqual({ kind: "yearClosed" });
  expect(await state({ closed: true, role: "owner" })).toEqual({ kind: "hidden" });
});
