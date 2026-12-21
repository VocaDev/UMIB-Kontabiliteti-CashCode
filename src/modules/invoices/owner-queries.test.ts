import { createClient } from "@supabase/supabase-js";
import { expect, it, vi } from "vitest";
import type { PeriodContext } from "../periods/queries";
import { getOwnerVatReturn } from "./owner-queries";

function context(reply: Response) {
  const fetch = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    expect(url.pathname).toBe("/rest/v1/vat_returns");
    expect(url.searchParams.get("select")).toBe("edi_ref,vat_due::text,credit_before::text");
    expect(url.searchParams.get("company_id")).toBe("eq.c1");
    expect(url.searchParams.get("period_id")).toBe("eq.jan");
    return reply;
  });
  const db = createClient("https://test.kontix.invalid", "test-key", { global: { fetch } });
  return { db, company: { id: "c1" }, period: { id: "jan" }, role: "owner" } as unknown as PeriodContext;
}

it("reads the selected company's filed VAT return with exact cents", async () => {
  const result = await getOwnerVatReturn(context(Response.json([{ edi_ref: "EDI-17", vat_due: "-900719925474099.99", credit_before: "0.00" }])));
  expect(result).toEqual({ ref: "EDI-17", toPay: BigInt(0), creditLeft: BigInt("90071992547409999") });
  const paid = await getOwnerVatReturn(context(Response.json([{ edi_ref: "EDI-18", vat_due: "54.00", credit_before: "36.00" }])));
  expect(paid).toEqual({ ref: "EDI-18", toPay: BigInt(1800), creditLeft: BigInt(0) });
});

it("returns null for an unfiled period and propagates database errors", async () => {
  await expect(getOwnerVatReturn(context(Response.json([])))).resolves.toBeNull();
  const error = { code: "42501", message: "denied" };
  await expect(getOwnerVatReturn(context(Response.json(error, { status: 403 })))).rejects.toEqual(error);
});
