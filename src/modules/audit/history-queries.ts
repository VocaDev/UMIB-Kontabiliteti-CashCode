import type { CompanyContext } from "../tenancy/queries";
import { readRows } from "../../lib/supabase/read";
import { auditMidnight, type AuditFilters, type AuditRow, readAuditCursor } from "./history";

export async function readAuditRows(
  { db, company }: CompanyContext,
  filters: AuditFilters,
  cursor: ReturnType<typeof readAuditCursor>,
  limit: number,
) {
  let query = db.from("audit_log").select("id::text,at,user_id,actor,action,entity,entity_id,data").eq("company_id", company.id);
  if (filters.person) query = filters.person === "ai" || filters.person === "system"
    ? query.eq("actor", filters.person) : query.eq("user_id", filters.person);
  if (filters.from) query = query.gte("at", auditMidnight(filters.from));
  if (filters.to) query = query.lt("at", auditMidnight(filters.to, true));
  if (filters.action === "reverse") query = query.or("action.eq.reverse,and(action.eq.post,data->>source.eq.reversal)");
  else if (filters.action === "approve") query = query.or("action.eq.approve,and(action.eq.post,data->>source.eq.ai)");
  else if (filters.action === "post") query = query.eq("action", "post").or("data->>source.is.null,and(data->>source.neq.reversal,data->>source.neq.ai)");
  else if (filters.action === "export") query = query.in("action", ["export", "export_pdf", "export_backup"]);
  else if (filters.action) query = query.eq("action", filters.action);
  if (cursor) query = query.or(`at.lt.${cursor.at},and(at.eq.${cursor.at},id.lt.${cursor.id})`);

  const { data, error } = await query.order("at", { ascending: false }).order("id", { ascending: false })
    .limit(limit).overrideTypes<AuditRow[], { merge: false }>();
  if (error || !data) throw error ?? new Error("Missing audit response");
  return data;
}

export async function auditActorNames(context: CompanyContext, rows: AuditRow[], includeMembers = false) {
  const { db, company } = context;
  const ids = new Set(rows.flatMap(({ user_id }) => user_id ? [user_id] : []));
  if (includeMembers) {
    const members = await readRows<{user_id: string}>((from, to) => db.from("company_members").select("user_id")
      .eq("company_id", company.id).order("user_id").range(from, to));
    for (const { user_id } of members) ids.add(user_id);
  }
  const names = new Map<string, string>();
  const users = [...ids];
  for (let offset = 0; offset < users.length; offset += 100) {
    const { data, error } = await db.from("profiles").select("id,full_name").in("id", users.slice(offset, offset + 100));
    if (error) throw error;
    for (const profile of data ?? []) if (profile.full_name.trim()) names.set(profile.id, profile.full_name.trim());
  }
  return names;
}
