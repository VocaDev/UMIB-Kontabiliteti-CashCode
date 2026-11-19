import { describe, expect, it } from "vitest";
import { kosovoToday } from "./dates";
import { createMockStore, defaultSeed, mockPostingContext } from "./mock-store";

const TODAY = "2026-11-16";
const C = "COMP_02";
const ME = "user-1";
const file = { companyId: C, fileName: "a.pdf", fileSha256: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" };
const make = (extra: Parameters<typeof createMockStore>[0] = {}) =>
  createMockStore({ today: () => TODAY, isMember: () => true, ...extra });

describe("mock documents store", () => {
  it("starts each company with documents in every status and two questions", async () => {
    const store = make();
    const docs = await store.listDocuments(ME, C);
    expect(new Set(docs.map((d) => d.status))).toEqual(new Set(["reading", "waiting", "done", "rejected"]));
    const questions = await store.listQuestions(ME, C);
    expect(questions.map((d) => d.id)).toEqual(["draft-4", "draft-3"]);
    expect(questions.every((d) => d.entryDate.startsWith("2026-10") && !d.changed)).toBe(true);
  });

  it("asks only about drafts that aren't safe", async () => {
    const store = make({
      seed: (id, today) => {
        const c = defaultSeed(id, today);
        c.drafts[0] = { ...c.drafts[0], grp: "safe" };
        return c;
      },
    });
    expect((await store.listQuestions(ME, C)).map((d) => d.id)).toEqual(["draft-3"]);
  });

  it("writes the document only in step 2, after the file is in Storage", async () => {
    const store = make();
    const prepared = await store.prepareUpload(ME, C);
    expect(prepared?.target).toBeNull();
    const before = (await store.listDocuments(ME, C)).length;
    expect((await store.listDocuments(ME, C)).some((d) => d.id === prepared?.id)).toBe(false);
    expect(await store.addDocument(ME, { ...file, id: prepared!.id })).toEqual({ ok: true });
    const docs = await store.listDocuments(ME, C);
    expect(docs).toHaveLength(before + 1);
    expect(docs[0]).toMatchObject({ id: prepared!.id, status: "reading", fileName: "a.pdf" });
  });

  it("refuses the same file (its SHA-256) twice in one company, not in another", async () => {
    const store = make();
    expect(await store.addDocument(ME, { ...file, id: "d1" })).toEqual({ ok: true });
    expect(await store.addDocument(ME, { ...file, id: "d2", fileName: "other-name.pdf" })).toEqual({ ok: false, code: "duplicate" });
    expect(await store.addDocument(ME, { ...file, id: "d3", fileSha256: "b".repeat(64) })).toEqual({ ok: true });
    expect(await store.addDocument(ME, { ...file, id: "d4", companyId: "COMP_01" })).toEqual({ ok: true });
  });

  it("posts a draft once and records its document", async () => {
    const store = make();
    expect(await store.postDraft(ME, C, "draft-4")).toMatchObject({ ok: true });
    expect(await store.postDraft(ME, C, "draft-4")).toEqual({ ok: false, code: "KX010" });
    expect(await store.postDraft(ME, C, "nope")).toEqual({ ok: false, code: "KX006" });
    expect((await store.listQuestions(ME, C)).map((d) => d.id)).toEqual(["draft-3"]);
    expect((await store.listDocuments(ME, C)).find((d) => d.id === "doc-4")?.status).toBe("done");
  });

  it("refuses to post into a sealed month with the ledger's KX004", async () => {
    const store = make({
      seed: (id, today) => {
        const c = defaultSeed(id, today);
        c.drafts[1] = { ...c.drafts[1], entryDate: "2026-09-30" };
        return c;
      },
    });
    expect(await store.postDraft(ME, C, "draft-3")).toEqual({ ok: false, code: "KX004" });
  });

  it("keeps companies apart", async () => {
    const store = make();
    await store.postDraft(ME, C, "draft-4");
    expect((await store.listQuestions(ME, "COMP_01")).length).toBe(2);
  });

  it("shows a user outside the company nothing, and lets them change nothing", async () => {
    const store = make({ isMember: (user, company) => user === ME && company === C });
    const OTHER = "user-2";
    expect(await store.listDocuments(OTHER, C)).toEqual([]);
    expect(await store.listQuestions(OTHER, C)).toEqual([]);
    expect(await store.prepareUpload(OTHER, C)).toBeNull();
    expect(await store.addDocument(OTHER, { ...file, id: "d1" })).toEqual({ ok: false, code: "notFound" });
    expect(await store.role(OTHER, C)).toBeNull();
    expect(await store.postDraft(OTHER, C, "draft-4")).toEqual({ ok: false, code: "KX006" });
    // The member still sees the draft, untouched.
    expect((await store.listQuestions(ME, C)).map((d) => d.id)).toEqual(["draft-4", "draft-3"]);
  });

  it("lets every signed-in user open only the demo company by default", async () => {
    const store = createMockStore({ today: () => TODAY });
    expect((await store.listDocuments(ME, C)).length).toBeGreaterThan(0);
    expect(await store.listDocuments(ME, "COMP_01")).toEqual([]);
    expect(await store.role(ME, C)).toBe("admin");
  });
});

describe("mockPostingContext and kosovoToday", () => {
  it("opens this month and the last, and seals the one before", () => {
    expect(mockPostingContext("2026-01-10")).toEqual({
      today: "2026-01-10",
      openMonths: ["2025-12", "2026-01"],
      sealedMonths: [{ month: "2025-11", sealedBy: "Kontabilisti" }],
    });
  });

  it("uses Kosovo time, not UTC", () => {
    expect(kosovoToday(new Date("2026-11-15T23:30:00Z"))).toBe("2026-11-16");
  });
});
