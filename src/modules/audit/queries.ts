import { readRows } from "../../lib/supabase/read";
import type { CompanyContext } from "@/modules/tenancy/queries";

type ChainRow = { seq: string; entry_no: string; entry_date: string; hash: string; prev_hash: string };

export async function getVerification({ db, company }: CompanyContext) {
  const chain = await readRows<ChainRow>((from, to) => db.from("journal_entries")
    .select("seq::text,entry_no,entry_date,hash,prev_hash").eq("company_id", company.id).order("seq").range(from, to));
  const { data, error } = await db.rpc("verify_chain", { p_company_id: company.id });
  if (error) return { chain, result: { status: "error" } } as const;
  // The scalar RPC returns null when the chain is intact.
  const seq = data;
  if (seq !== null && (!Number.isSafeInteger(seq) || seq < 1)) return { chain, result: { status: "error" } } as const;
  if (seq !== null) return { chain, result: { status: "broken", seq: String(seq) } } as const;
  return { chain, result: { status: chain.length > 0 ? "valid" : "empty" } } as const;
}
