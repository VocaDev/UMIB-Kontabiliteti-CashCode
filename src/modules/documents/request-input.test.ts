import { expect, it } from "vitest";
import { parseDocumentRequest, requestFailure } from "./request-input";
it("validates a November bank statement request and rejects bad dates or kinds", () => {
  const form = new FormData();
  Object.entries({ kind: "bank_statement", month: "2026-11", due: "2026-12-20", note: " Ekstrakti " }).forEach(([key,value]) => form.set(key,value));
  expect(parseDocumentRequest(form)).toEqual({kind:"bank_statement",month:"2026-11-01",dueDate:"2026-12-20",note:"Ekstrakti"});
  form.set("month","2026-13"); expect(parseDocumentRequest(form)).toBeNull();
  form.set("month","2026-11"); form.set("kind","bad"); expect(parseDocumentRequest(form)).toBeNull();
});
it("maps real request refusal codes", () => {
  expect(requestFailure({message:"KX006"})).toBe("forbidden");
  expect(requestFailure({message:"KX010"})).toBe("closed");
  expect(requestFailure({message:"KX023"})).toBe("tooMany");
});
