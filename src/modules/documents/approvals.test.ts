import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DraftCard, DraftGroup } from "./types";

// Për miratim (#181): the read across clients, and the grouping and ids of "Mirato të sigurtat".
// A real Supabase client over a scripted fetch, standing in for the database and its row security.
vi.mock("../../lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("../ledger", () => ({ postDraft: vi.fn(), rejectDraft: vi.fn() }));
const { approvalClients, getApprovalDraft, getApprovalQueue, groupDrafts, safeIds } = await import("./approvals");
const { approveHref, notPostedKey, pickClient } = await import("./approval-groups");

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [A, B, OWNED] = [id(1), id(2), id(3)];
const company = (cid: string, name: string) => ({ id: cid, name, nui: null, color: null, vat_registered: true });

type Row = { id: string; company_id: string; grp: DraftGroup; debit?: string };
let rows: Row[];
let calls: URL[];
let failCheck = false;

const db = createClient("https://test.kontix.invalid", "test-key", {
  global: {
    fetch: async (url) => {
      const u = new URL(String(url));
      calls.push(u);
      if (u.pathname.endsWith("/rpc/draft_check")) {
        return failCheck ? Response.json({ message: "boom" }, { status: 500 }) : Response.json({ warnings: [], last_entries: [] });
      }
      if (u.pathname.endsWith("/documents")) return Response.json([{ id: id(91), file_name: "fatura.pdf", mime_type: "application/pdf" }]);
      const one = /^eq\.(.*)$/.exec(u.searchParams.get("id") ?? "")?.[1];
      // Row security and the filter: only the companies asked for come back.
      const asked = /^in\.\((.*)\)$/.exec(u.searchParams.get("company_id") ?? "")?.[1].split(",") ?? [];
      return Response.json(rows.filter((r) => asked.includes(r.company_id) && (!one || r.id === one)).map((r) => ({
        id: r.id, company_id: r.company_id, document_id: id(91), entry_date: "2026-11-20", description: "Fatura", question: null,
        changed: false, reason: "E njëjta si muajin e kaluar", grp: r.grp, partner: { name: "Metro Office Solutions" },
        lines: [{ line_no: 1, debit: r.debit ?? "59.00", credit: "0.00", confidence: "0.99", account: null, vat: null },
          { line_no: 2, debit: "0.00", credit: r.debit ?? "59.00", confidence: "0.99", account: null, vat: null }],
      })));
    },
  },
});

beforeEach(() => {
  calls = [];
  failCheck = false;
  rows = [
    { id: id(11), company_id: A, grp: "safe" },
    { id: id(12), company_id: A, grp: "decide" },
    { id: id(21), company_id: B, grp: "safe" },
    { id: id(22), company_id: B, grp: "ask_owner" },
    { id: id(31), company_id: OWNED, grp: "safe" },
  ];
});

const members = [
  { company: company(A, "Furra Dardania"), role: "accountant" as const },
  { company: company(B, "Hotel Bjeshka"), role: "admin" as const },
  { company: company(OWNED, "Biznesi im"), role: "owner" as const },
];

describe("getApprovalQueue", () => {
  it("asks only for the clients where the user is admin or accountant, never an owner's company", async () => {
    const clients = await getApprovalQueue(db, members);
    const read = calls.find((u) => u.pathname.endsWith("/entry_drafts"))!;
    expect(read.searchParams.get("company_id")).toBe(`in.(${A},${B})`);
    expect(read.searchParams.get("status")).toBe("eq.draft");
    expect(read.searchParams.get("source")).toBe("eq.ai");
    expect(clients.map((c) => c.name)).toEqual(["Furra Dardania", "Hotel Bjeshka"]);
  });

  it("a draft of client B never shows under client A", async () => {
    const [a, b] = await getApprovalQueue(db, members);
    expect(a.drafts.map((d) => d.id)).toEqual([id(11), id(12)]);
    expect(b.drafts.map((d) => d.id)).toEqual([id(21), id(22)]);
    expect(a.drafts.every((d) => d.companyId === A)).toBe(true);
    expect(b.drafts.every((d) => d.companyId === B)).toBe(true);
  });

  it("leaves out a client with nothing waiting, and reads nothing for an owner alone", async () => {
    rows = rows.filter((r) => r.company_id !== B);
    expect((await getApprovalQueue(db, members)).map((c) => c.id)).toEqual([A]);
    calls = [];
    expect(await getApprovalQueue(db, [members[2]])).toEqual([]);
    expect(calls).toEqual([]);
  });
});

describe("getApprovalDraft", () => {
  it("opens a waiting draft of a client, with its client and document", async () => {
    const found = await getApprovalDraft(db, members, id(21));
    expect(found?.client.name).toBe("Hotel Bjeshka");
    expect(found?.draft.id).toBe(id(21));
    expect(found?.document).toEqual({ id: id(91), fileName: "fatura.pdf", mimeType: "application/pdf" });
  });

  it("gives nothing for a draft of the owner's company, or for an owner alone", async () => {
    expect(await getApprovalDraft(db, members, id(31))).toBeNull();
    calls = [];
    expect(await getApprovalDraft(db, [members[2]], id(31))).toBeNull();
    expect(calls).toEqual([]);
  });
});

describe("when draft_check fails", () => {
  it("still shows every client's drafts, marks them unchecked, and leaves them out of bulk approval", async () => {
    failCheck = true;
    const clients = await getApprovalQueue(db, members);
    expect(clients.map((c) => c.drafts.length)).toEqual([2, 2]);
    expect(clients[0].drafts[0].checkFailed).toBe(true);
    expect(safeIds(clients)).toEqual([]);
  });
});

describe("approvalClients", () => {
  it("offers every client where the user is admin or accountant, with drafts or not, never an owner's company", () => {
    expect(approvalClients(members)).toEqual([{ id: A, name: "Furra Dardania" }, { id: B, name: "Hotel Bjeshka" }]);
  });
});

describe("the client filter", () => {
  it("stays on client A after A's last draft is approved, so the page never falls back to every client", async () => {
    rows = rows.filter((r) => r.company_id !== A);
    const clients = await getApprovalQueue(db, members);
    expect(clients.map((c) => c.id)).toEqual([B]);
    expect(pickClient(approvalClients(members), A)).toBe(A);
    // What "Mirato të sigurtat" would send on that page: nothing of B's.
    expect(safeIds(clients.filter((c) => c.id === pickClient(approvalClients(members), A)))).toEqual([]);
  });

  it("shows every client for an id that isn't one of the user's clients", () => {
    expect(pickClient(approvalClients(members), OWNED)).toBeUndefined();
    expect(pickClient(approvalClients(members), undefined)).toBeUndefined();
  });
});

describe("the filter before the limit", () => {
  it("reads only the chosen client's drafts, so the 200 count is that client's", async () => {
    const clients = await getApprovalQueue(db, members, B);
    expect(clients.map((c) => c.id)).toEqual([B]);
    const read = calls.find((u) => u.pathname.endsWith("/entry_drafts"))!;
    expect(read.searchParams.get("company_id")).toBe(`in.(${B})`);
    expect(read.searchParams.get("limit")).toBe("200");
  });
});

describe("approveHref", () => {
  it("keeps the client filter on the list and on an opened draft, and drops a value that isn't an id", () => {
    expect(approveHref(A)).toBe(`/approve?client=${A}`);
    expect(approveHref(A, id(21))).toBe(`/approve/${id(21)}?client=${A}`);
    expect(approveHref(undefined, id(21))).toBe(`/approve/${id(21)}`);
    expect(approveHref("x&y")).toBe("/approve");
  });
});

describe("notPostedKey", () => {
  it("uses the ledger's text for its codes, its own for KX014 and a rejected draft, else a general one", () => {
    expect(notPostedKey("KX004")).toBe("ledger.error.KX004");
    expect(notPostedKey("KX014")).toBe("approve.error.KX014");
    expect(notPostedKey("rejected")).toBe("approve.error.rejected");
    expect(notPostedKey("KX099")).toBe("approve.error.failed");
    expect(notPostedKey("failed")).toBe("approve.error.failed");
  });
});

describe("groupDrafts and safeIds", () => {
  const card = (n: number, companyId: string, grp: DraftGroup, hasLines = true, warnings: DraftCard["warnings"] = []) =>
    ({ id: id(n), companyId, grp, hasLines, warnings }) as DraftCard;
  const clients = [
    { id: A, name: "A", color: "", drafts: [card(11, A, "safe"), card(12, A, "decide"), card(13, A, "safe", false),
      card(14, A, "safe", true, [{ code: "unusual_amount", total: "900.00", usual: "100.00" }])] },
    { id: B, name: "B", color: "", drafts: [card(21, B, "safe"), card(22, B, "ask_owner")] },
  ];

  it("leaves a safe draft with a warning out of \"Mirato të sigurtat\"", () => {
    expect(safeIds(clients, A)).not.toContain(id(14));
  });

  it("splits a client's drafts into the three groups", () => {
    const groups = groupDrafts(clients[0].drafts);
    expect(groups.safe.map((d) => d.id)).toEqual([id(11), id(13), id(14)]);
    expect(groups.decide.map((d) => d.id)).toEqual([id(12)]);
    expect(groups.ask_owner).toEqual([]);
  });

  it("\"Mirato të sigurtat\" sends only safe drafts that have lines", () => {
    expect(safeIds(clients)).toEqual([id(11), id(21)]);
  });

  it("for one client it never sends another client's drafts", () => {
    expect(safeIds(clients, A)).toEqual([id(11)]);
    expect(safeIds(clients, B)).toEqual([id(21)]);
  });
});
