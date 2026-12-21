import { parseDateInput } from "../../components/ui/postingDate";

export const REQUEST_KINDS = ["invoice", "receipt", "bank_statement", "other"] as const;
export const REQUEST_ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export function parseDocumentRequest(form: FormData) {
  const kind = REQUEST_KINDS.find((key) => key === form.get("kind"));
  const note = String(form.get("note") ?? "").trim();
  const month = String(form.get("month") ?? "");
  const dueDate = parseDateInput(String(form.get("due") ?? ""));
  if (!kind || note.length > 500 || !/^\d{4}-\d{2}$/.test(month) || !parseDateInput(month + "-01") || !dueDate) return null;
  return { kind, note: note || null, month: month + "-01", dueDate };
}
export const requestFailure = (error: { message?: string; code?: string }) =>
  /\bKX006\b/.test(error.message ?? "") || error.code === "42501" ? "forbidden"
    : /\bKX010\b/.test(error.message ?? "") ? "closed"
    : /\bKX023\b/.test(error.message ?? "") ? "tooMany" : "failed";
