// The import store on the database (#122): reads and writes as the signed-in user, never with a
// service key. The browser uploads the file itself to the bucket "imports", object
// "{companyId}/{batchId}", where the import job reads it and writes import_rows.
// Relative imports, so the tests can load this file (vitest has no "@/" alias).
import { readRows } from "../../lib/supabase/read";
import { createClient } from "../../lib/supabase/server";
import { openingErrors } from "./opening-validation";
import { fromParserOutput, type ParserImportRow, type ParserSummary } from "./parser-shape";
import type { ConfirmResult, ImportStore } from "./store";
import type { BatchStatus, ImportKind } from "./types";

type BatchRow = { id: string; company_id: string; kind: ImportKind; file_name: string; status: BatchStatus; failure_code: string | null; summary: ParserSummary | null };

// confirm_import's codes (see its comment in the migration of #122).
const CONFIRM_ERRORS = [["KX006", "notFound"], ["KX010", "alreadyImported"], ["KX015", "notReady"]] as const;

export function createSupabaseStore({ client = createClient } = {}): ImportStore {
  return {
    async prepareImport(input) {
      const db = await client();
      const { data, error } = await db
        .from("import_batches")
        .insert({ company_id: input.companyId, kind: input.kind, bank_account_id: input.bankAccountId, file_name: input.fileName })
        .select("id")
        .single();
      // RLS: not an admin or accountant of the company. Foreign key: not the company's bank account.
      if (error?.code === "42501" || error?.code === "23503") return null;
      if (error || !data) throw new Error(`import_batches insert failed (${error?.code ?? "unknown"})`);
      return { batchId: data.id, path: `${input.companyId}/${data.id}` };
    },

    async queueImport(batchId) {
      const db = await client();
      const { error } = await db.rpc("queue_import", { p_batch_id: batchId });
      if (!error) return true;
      if (error.message?.includes("KX006")) return false;
      throw new Error(`queue_import failed (${error.code ?? "unknown"})`);
    },

    async getBatch(companyId, batchId) {
      const db = await client();
      const { data, error } = await db
        .from("import_batches")
        .select("id, company_id, kind, file_name, status, failure_code, summary")
        .eq("id", batchId)
        .eq("company_id", companyId)
        .maybeSingle();
      if (error) throw new Error(`import_batches read failed (${error.code})`);
      if (!data) return null;
      const batch = data as BatchRow;
      // The rows exist only once the job has finished.
      const rows =
        batch.status === "ready" || batch.status === "confirmed"
          ? await readRows<ParserImportRow>((from, to) =>
              db.from("import_rows").select("row_no, fields, error_code").eq("batch_id", batchId).eq("company_id", companyId).order("row_no").range(from, to),
            )
          : [];
      const preview = fromParserOutput(rows, batch.summary ?? {});
      if (batch.kind === "opening_balances" && batch.status === "ready" && preview.rows.length) {
        const [accounts, partners] = await Promise.all([
          readRows<{ code: string; type: string }>((from, to) => db.from("accounts").select("code,type").eq("company_id", companyId).eq("is_active", true).eq("is_postable", true).order("id").range(from, to)),
          readRows<{ nui: string | null }>((from, to) => db.from("partners").select("nui").eq("company_id", companyId).order("id").range(from, to)),
        ]);
        preview.errors.push(...openingErrors(preview.rows,
          new Set(accounts.filter((a) => a.type !== "revenue" && a.type !== "expense").map((a) => a.code)),
          new Set(partners.flatMap((p) => p.nui ? [p.nui] : []))));
      }
      return {
        id: batch.id,
        companyId: batch.company_id,
        kind: batch.kind,
        fileName: batch.file_name,
        status: batch.status,
        failureCode: batch.failure_code,
        ...preview,
      };
    },

    async confirm(batchId): Promise<ConfirmResult> {
      const db = await client();
      const { data, error } = await db.rpc("confirm_import", { p_batch_id: batchId });
      if (!error) return { ok: true, added: Number(data) };
      const known = CONFIRM_ERRORS.find(([code]) => error.message?.includes(code));
      if (known) return { ok: false, code: known[1] };
      throw new Error(`confirm_import failed (${error.code ?? "unknown"})`);
    },

    async cancel(companyId, batchId) {
      const db = await client();
      // RLS lets only an open batch change, and only to "cancelled": no row back means too late.
      const { data, error } = await db.from("import_batches").update({ status: "cancelled" }).eq("id", batchId).eq("company_id", companyId).select("id");
      if (error) throw new Error(`import_batches update failed (${error.code})`);
      return (data?.length ?? 0) > 0;
    },
  };
}

export const supabaseStore = createSupabaseStore();
