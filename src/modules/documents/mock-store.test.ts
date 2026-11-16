import { describe, expect, it } from "vitest";
import { createMockStore, kosovoToday, mockPostingContext } from "./mock-store";

const TODAY = "2026-11-16";
const C = "COMP_02";

describe("mock documents store", () => {
  it("starts each company with documents in every status and two open drafts", async () => {
    const store = createMockStore(() => TODAY);
    const docs = await store.listDocuments(C);
    expect(new Set(docs.map((d) => d.status))).toEqual(new Set(["reading", "waiting", "done", "rejected"]));
    const drafts = await store.listOpenDrafts(C);
    expect(drafts.map((d) => d.id)).toEqual(["draft-4", "draft-3"]);
    expect(drafts.every((d) => d.entryDate.startsWith("2026-10"))).toBe(true);
  });

  it("shows an upload only after the file is in Storage", async () => {
    const store = createMockStore(() => TODAY);
    const { id, target } = await store.addDocument({ companyId: C, fileName: "a.pdf", mimeType: "application/pdf", sizeBytes: 10, uploadedBy: "u1" });
    expect(target).toBeNull();
    expect((await store.listDocuments(C)).some((d) => d.id === id)).toBe(false);
    expect(await store.markUploaded(C, id)).toBe(true);
    expect((await store.listDocuments(C))[0]).toMatchObject({ id, status: "reading", fileName: "a.pdf" });
    expect(await store.markUploaded(C, "nope")).toBe(false);
  });

  it("posts a draft once, records its document and keeps it out of the open list", async () => {
    const store = createMockStore(() => TODAY);
    expect(await store.postDraft(C, "draft-4", "u1")).toEqual({ ok: true });
    expect(await store.postDraft(C, "draft-4", "u1")).toEqual({ ok: false, code: "posted" });
    expect(await store.postDraft(C, "nope", "u1")).toEqual({ ok: false, code: "notFound" });
    expect((await store.listOpenDrafts(C)).map((d) => d.id)).toEqual(["draft-3"]);
    expect((await store.listDocuments(C)).find((d) => d.id === "doc-4")?.status).toBe("done");
  });

  it("changes a draft's amount and date and drops the AI's question", async () => {
    const store = createMockStore(() => TODAY);
    expect(await store.changeDraft(C, "draft-3", { amount: "230.00", entryDate: "2026-11-02" })).toBe(true);
    expect((await store.listOpenDrafts(C)).find((d) => d.id === "draft-3")).toMatchObject({
      amount: "230.00",
      entryDate: "2026-11-02",
      question: null,
    });
  });

  it("refuses to post into a sealed month", async () => {
    const store = createMockStore(() => TODAY);
    await store.changeDraft(C, "draft-3", { amount: "230.00", entryDate: "2026-09-30" });
    expect(await store.postDraft(C, "draft-3", "u1")).toEqual({ ok: false, code: "sealed" });
  });

  it("keeps companies apart", async () => {
    const store = createMockStore(() => TODAY);
    await store.postDraft(C, "draft-4", "u1");
    expect((await store.listOpenDrafts("COMP_01")).length).toBe(2);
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
