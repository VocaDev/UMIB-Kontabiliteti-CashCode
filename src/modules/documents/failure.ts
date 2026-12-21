// Why the AI couldn't read a document (#389): the reading job's error code (services/ai) as one plain sentence,
// and the read of that code for a list of documents. Members may read their companies' jobs.
import type { CompanyContext } from "../tenancy/queries";

const REASONS = {
  daily_limit: "dailyLimit",
  too_many_pages: "tooManyPages",
  pdf_encrypted: "password",
  image_too_large: "tooLarge", file_too_large: "tooLarge",
  pdf_unreadable: "damaged", image_unreadable: "damaged", empty_file: "damaged", unsupported_type: "damaged",
  refused: "unclear", truncated: "unclear", schema_invalid: "unclear", no_output: "unclear",
  no_default_category: "noAccount", no_posting_account: "noAccount",
} as const;
type Reason = (typeof REASONS)[keyof typeof REASONS] | "service";

/** The message of a failure code. An unknown one (the service was down, a crash) says to try again. */
export function failureKey(code: string) {
  const reason: Reason = Object.hasOwn(REASONS, code) ? REASONS[code as keyof typeof REASONS] : "service";
  return `business.documents.failed.${reason}` as const;
}

type JobRow = { target_id: string; status: string; error_code: string | null };

/**
 * The failure code of each document that failed: the ones "rejected" whose last reading job failed. A document
 * rejected with "Jo" has a job that is done, so it isn't in the answer. The database decides the same way
 * (failed_document_job).
 */
export async function readFailures(db: CompanyContext["db"], documents: { id: string; status: string }[]): Promise<Map<string, string>> {
  const rejected = documents.filter(({ status }) => status === "rejected").map(({ id }) => id);
  const failures = new Map<string, string>();
  const seen = new Set<string>();
  // In parts, so a long list never makes the address of the request too long.
  for (let from = 0; from < rejected.length; from += 100) {
    const { data, error } = await db.from("jobs").select("target_id, status, error_code")
      .eq("type", "read_document").in("target_id", rejected.slice(from, from + 100))
      .order("created_at", { ascending: false }).order("id");
    if (error) throw new Error(`document jobs read failed (${error.code})`);
    for (const job of (data ?? []) as JobRow[]) {
      if (seen.has(job.target_id)) continue;
      seen.add(job.target_id);
      if (job.status === "failed") failures.set(job.target_id, job.error_code ?? "failed");
    }
  }
  return failures;
}

/** The failed document an expense is typed from ("Shkruaje vetë"), or null when it isn't one of the open company's. */
export async function getFailedDocument({ db, company }: Pick<CompanyContext, "db" | "company">, id: string | null): Promise<{ id: string; fileName: string } | null> {
  if (!id) return null;
  const { data, error } = await db.from("documents").select("id, file_name, status").eq("company_id", company.id).eq("id", id).maybeSingle();
  if (error) throw new Error(`document read failed (${error.code})`);
  if (!data || !(await readFailures(db, [data])).has(data.id)) return null;
  return { id: data.id, fileName: data.file_name };
}
