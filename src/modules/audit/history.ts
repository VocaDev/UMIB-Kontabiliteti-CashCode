import type { MessageKey } from "../../components/shell/messages";
import type { T } from "../../components/business/i18n";

export const HISTORY_PAGE_SIZE = 50;
export const HISTORY_EXPORT_LIMIT = 5000;
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export const isAuditId = (value: string | null): value is string => !!value && UUID.test(value);

export const AUDIT_ACTIONS = {
  post: "audit.post", approve: "audit.approve", reverse: "audit.reverse",
  seal: "audit.seal", reopen: "audit.reopen", reconcile: "audit.reconcile",
  invite: "audit.invite", import: "audit.import", export: "audit.export",
  export_pdf: "audit.export", export_backup: "audit.export", queue_import: "audit.queueImport",
  create_company: "audit.createCompany", open_year: "audit.openYear", close_year: "audit.closeYear", upload: "audit.upload",
  reject: "audit.reject", add_bank_line: "audit.addBankLine", file_vat: "audit.fileVat",
  request_document: "audit.request", fulfil_request: "audit.fulfil", cancel_request: "audit.cancelRequest",
  answer_request: "audit.answer", retry_document: "audit.retryDocument",
  remind_request: "audit.remind", accept: "audit.acceptInvite", revoke: "audit.revokeInvite",
  add_partner: "audit.addPartner", ask_about_line: "audit.askLine", answer_line: "audit.answerLine",
  reopen_request: "audit.reopenRequest", send_month_report: "audit.sendReport", retry_job: "audit.retryJob",
} as const satisfies Record<string, MessageKey>;

export const filterActions = ["post", "approve", "reverse", "seal", "reopen", "reconcile", "invite",
  "import", "export", "queue_import", "create_company", "open_year", "upload", "reject", "add_bank_line", "file_vat",
  "request_document", "fulfil_request", "cancel_request", "answer_request", "retry_document", "remind_request", "accept", "revoke",
  "close_year", "add_partner", "ask_about_line", "answer_line", "reopen_request", "send_month_report", "retry_job"] as const;
type FilterAction = typeof filterActions[number];
type Cursor = { at: string; id: string };
export type AuditFilters = {
  person: string | null; action: FilterAction | null; from: string | null; to: string | null;
};

export type AuditRow = {
  id: string; at: string; user_id: string | null; actor: "user" | "ai" | "system";
  action: string; entity: string | null; entity_id: string | null;
  data: { entry_no?: string; source?: string; entry_id?: string; reason?: string; year?: number; month?: number | string; kind?: string; due_date?: string; email?: string };
};

function day(value: string | null) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const parsed = new Date(value);
  return Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === value ? value : null;
}

export function readAuditFilters(params: Pick<URLSearchParams, "get">): AuditFilters | null {
  const person = params.get("person") || null;
  const requested = params.get("action") || null;
  const start = params.get("from") || null;
  const end = params.get("to") || null;
  const action = filterActions.find((value) => value === requested) ?? null;
  const from = day(start);
  const to = day(end);
  if ((person && !isAuditId(person) && person !== "ai" && person !== "system") ||
      (requested && !action) || (start && !from) || (end && !to) || (from && to && from > to)) return null;
  return { person, action, from, to };
}

// At 00:00 UTC, Kosovo is still on the offset that applied at local midnight,
// including the days the clock changes. The end date is exclusive midnight of the following day.
export function auditMidnight(value: string, next = false) {
  const date = new Date(value);
  if (next) date.setUTCDate(date.getUTCDate() + 1);
  const zone = new Intl.DateTimeFormat("en", { timeZone: "Europe/Belgrade", timeZoneName: "longOffset" })
    .formatToParts(date).find((part) => part.type === "timeZoneName")!.value.replace("GMT", "");
  return new Date(`${date.toISOString().slice(0, 10)}T00:00:00${zone}`).toISOString();
}

export function readAuditCursor(value: string | null): Cursor | null {
  const [at, id, extra] = (value ?? "").split("~");
  if (extra !== undefined || !id || !/^[1-9]\d{0,18}$/.test(id) ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:\d{2})$/.test(at) ||
      !Number.isFinite(Date.parse(at))) return null;
  return { at, id };
}

export const auditCursor = ({ at, id }: Cursor) => `${at}~${id}`;

export function auditPresentation(row: AuditRow, names: ReadonlyMap<string, string>, t: T) {
  const recorded = row.action === "post" && row.data.source === "reversal" ? "reverse"
    : row.action === "post" && row.data.source === "ai" ? "approve" : row.action;
  const action = Object.hasOwn(AUDIT_ACTIONS, recorded) ? t(AUDIT_ACTIONS[recorded as keyof typeof AUDIT_ACTIONS]) : recorded;
  const person = row.actor === "user" ? (row.user_id && names.get(row.user_id)) || t("audit.unknown") : t(`audit.${row.actor}`);
  const kind = (["invoice", "receipt", "bank_statement", "other"] as const).find((value) => value === row.data.kind);
  const kindLabel = kind ? t(`ceo.requests.${kind}`) : row.data.kind;
  const details = row.data.entry_no ?? (row.data.year && row.data.month
    ? `${String(row.data.month).padStart(2, "0")}.${row.data.year}` : "");
  let entryId: string | null = null;
  if (row.entity === "journal_entries" && isAuditId(row.entity_id)) entryId = row.entity_id;
  if (row.action === "reconcile" && isAuditId(row.data.entry_id ?? null)) entryId = row.data.entry_id!;
  return { action, person, description: [details, row.data.email, kindLabel, typeof row.data.month === "string" ? row.data.month.replace(/^(\d{4})-(\d{2}).*$/, "$2.$1") : null, row.data.reason].filter(Boolean).join(" · ") || action, entryId };
}
