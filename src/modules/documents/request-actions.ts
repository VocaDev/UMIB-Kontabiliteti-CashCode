"use server";

import { revalidatePath } from "next/cache";
import { resolveCompany } from "../tenancy/queries";
import { parseDocumentRequest, REQUEST_ID, requestFailure } from "./request-input";

export type RequestResult = "ok" | "invalid" | "forbidden" | "closed" | "tooMany" | "failed";

export async function changeDocumentRequest(companyId: string, form: FormData): Promise<RequestResult> {
  try {
    const context = await resolveCompany();
    if (context.status !== "ready" || context.role === "owner" || context.company.id !== companyId) return "forbidden";
    const { db } = context;
    const operation = form.get("operation");
    let error;
    if (operation === "create") {
      const input = parseDocumentRequest(form);
      if (!input) return "invalid";
      ({ error } = await db.rpc("request_document", {
        p_company_id: companyId, p_kind: input.kind, p_note: input.note, p_month: input.month, p_due_date: input.dueDate,
      }));
    } else if (operation === "remind" || operation === "cancel") {
      const requestId = String(form.get("request") ?? "");
      if (!REQUEST_ID.test(requestId)) return "invalid";
      const request = await db.from("document_requests").select("id,status").eq("company_id", companyId).eq("id", requestId).maybeSingle();
      if (request.error) return "failed";
      if (!request.data) return "forbidden";
      if (request.data.status !== "open") return "closed";
      ({ error } = await db.rpc(operation === "remind" ? "remind_request" : "cancel_request", { p_request_id: requestId }));
    } else return "invalid";
    if (error) return requestFailure(error);
    for (const path of ["/documents", "/today", "/send-documents", "/summary"]) revalidatePath(path);
    return "ok";
  } catch { return "failed"; }
}
