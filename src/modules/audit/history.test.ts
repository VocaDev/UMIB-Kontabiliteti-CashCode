import { describe, expect, it } from "vitest";
import type { T } from "../../components/business/i18n";
import { readdirSync, readFileSync } from "node:fs";
import { AUDIT_ACTIONS, auditCursor, auditMidnight, auditPresentation, filterActions, readAuditCursor, readAuditFilters, type AuditRow } from "./history";
import { auditCsv } from "./history-csv";

const id = "e76bc671-3272-4372-9816-9a0f3bd0446c";
const t: T = (key) => key;
const row: AuditRow = {
  id: "9007199254740993", at: "2026-10-25T10:00:00.123456+00:00", user_id: id, actor: "user",
  action: "post", entity: "journal_entries", entity_id: id, data: { entry_no: "RK-2026-0001", source: "reversal" },
};

describe("audit history", () => {
  it("validates date, person and action filters before any database request", () => {
    expect(readAuditFilters(new URLSearchParams({ person: id, action: "export", from: "2026-10-01", to: "2026-10-31" })))
      .toEqual({ person: id, action: "export", from: "2026-10-01", to: "2026-10-31" });
    for (const invalid of ["person=broken", "action=bogus", "to=2026-02-29", "from=2026-12-30&to=2026-01-01"]) {
      expect(readAuditFilters(new URLSearchParams(invalid))).toBeNull();
    }
  });

  it("uses Kosovo day bounds across the autumn clock change", () => {
    expect(auditMidnight("2026-10-25")).toBe("2026-10-24T22:00:00.000Z");
    expect(auditMidnight("2026-10-25", true)).toBe("2026-10-25T23:00:00.000Z");
  });

  it("round trips a tied timestamp and large audit identity without rounding", () => {
    expect(readAuditCursor(auditCursor(row))).toEqual({ id: row.id, at: row.at });
    expect(readAuditCursor(`${row.at}~1),or(`)).toBeNull();
  });

  it("presents a real reversal with the actor and journal reference", () => {
    expect(auditPresentation(row, new Map([[id, "Çlirim"]]), t)).toEqual({
      action: "audit.reverse", person: "Çlirim", description: "RK-2026-0001", entryId: id,
    });
    expect(auditPresentation({ ...row, action: "approve", actor: "ai", entity: null }, new Map(), t))
      .toMatchObject({ person: "audit.ai", action: "audit.approve", entryId: null });
  });

  it("recognizes approval posts and new request actions from the database", () => {
    expect(auditPresentation({ ...row, data: { source: "ai", entry_no: "RK-2026-0002" } }, new Map(), t).action).toBe("audit.approve");
    expect(auditPresentation({ ...row, action: "request_document", data: { kind: "bank_statement", month: "2026-11-01" } }, new Map(), t)).toMatchObject({ action: "audit.request", description: "ceo.requests.bank_statement · 11.2026" });
  });

  it("preserves filter order and quotes Albanian text and formula-like values in CSV", () => {
    const row2 = { ...row, action: "seal", data: { reason: 'Muaji, "i mbyllur"' } };
    const csv = auditCsv([row, row2], new Map([[id, "  =Çlirim"]]), t);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("'=Çlirim,audit.reverse,RK-2026-0001\r\n");
    expect(csv).toContain("'=Çlirim,audit.seal,\"Muaji, \"\"i mbyllur\"\"\"\r\n");
  });
});

describe("the actions the database writes", () => {
  it("all have a name and a filter, so no page shows a code", () => {
    const folder = new URL("../../../supabase/migrations/", import.meta.url);
    const written = new Set(readdirSync(folder).flatMap((file) =>
      [...readFileSync(new URL(file, folder), "utf8").matchAll(/insert into public\.audit_log[^;]*?'(?:user|ai|system)',\s*'([a-z_]+)'/g)].map((match) => match[1])));
    expect(written.size).toBeGreaterThan(20);
    expect([...written].filter((action) => !Object.hasOwn(AUDIT_ACTIONS, action))).toEqual([]);
    expect([...written].filter((action) => !(filterActions as readonly string[]).includes(action) && !["export_pdf", "export_backup"].includes(action))).toEqual([]);
  });
});
