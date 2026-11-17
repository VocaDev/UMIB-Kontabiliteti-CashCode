import { describe, expect, it } from "vitest";
import { parseDraftChange, parseNewDocument, parseTarget, parseUploadRequest } from "./schema";

const upload = { companyId: "COMP_02", fileName: "fatura.pdf", mimeType: "application/pdf", sizeBytes: 2048 };

describe("parseUploadRequest", () => {
  it("accepts a PDF, JPEG, PNG or WebP up to 10 MB", () => {
    expect(parseUploadRequest(upload)).toEqual({ ok: true, data: upload });
  });

  it("repeats the browser checks on the server", () => {
    expect(parseUploadRequest({ ...upload, mimeType: "image/gif", fileName: "a.gif" })).toEqual({ ok: false, code: "fileType" });
    expect(parseUploadRequest({ ...upload, sizeBytes: 10 * 1024 * 1024 + 1 })).toEqual({ ok: false, code: "fileSize" });
    expect(parseUploadRequest({ ...upload, sizeBytes: 0 })).toEqual({ ok: false, code: "fileEmpty" });
  });

  it.each([
    { ...upload, companyId: "" },
    { ...upload, companyId: "../other" },
    { ...upload, fileName: "  " },
    { ...upload, sizeBytes: "big" },
    { ...upload, sizeBytes: -1 },
    null,
  ])("rejects a malformed request %#", (bad) => {
    expect(parseUploadRequest(bad)).toEqual({ ok: false, code: "invalid" });
  });
});

describe("parseTarget", () => {
  it("accepts simple ids only", () => {
    expect(parseTarget({ companyId: "COMP_02", id: "draft-4" }).ok).toBe(true);
    expect(parseTarget({ companyId: "COMP_02", id: "x'; drop" }).ok).toBe(false);
  });
});

describe("parseDraftChange", () => {
  const base = { companyId: "COMP_02", id: "draft-4" };

  it("takes a decimal amount and a date as typed or ISO", () => {
    expect(parseDraftChange({ ...base, amount: "130.50", entryDate: "27.10.2026" })).toEqual({
      ok: true,
      data: { ...base, amount: "130.50", entryDate: "2026-10-27" },
    });
  });

  it.each([
    { amount: "0.00", entryDate: "2026-10-27" },
    { amount: "-5.00", entryDate: "2026-10-27" },
    { amount: "1,5", entryDate: "2026-10-27" },
    { amount: "130.50", entryDate: "31.11.2026" },
    { amount: "", entryDate: "" },
  ])("rejects $amount on $entryDate", (change) => {
    expect(parseDraftChange({ ...base, ...change })).toEqual({ ok: false, code: "invalid" });
  });
});

describe("parseNewDocument", () => {
  it("checks the file again and takes the id from step 1", () => {
    expect(parseNewDocument({ ...upload, id: "6f1c2a9e-0b7d-4a51-9a0e-3c5d2b1f4e88" })).toEqual({
      ok: true,
      data: { ...upload, id: "6f1c2a9e-0b7d-4a51-9a0e-3c5d2b1f4e88" },
    });
    expect(parseNewDocument({ ...upload, id: "../x" })).toEqual({ ok: false, code: "invalid" });
    expect(parseNewDocument({ ...upload, id: "d1", sizeBytes: 0 })).toEqual({ ok: false, code: "fileEmpty" });
  });
});

describe("parseDraftChange: the amount fits NUMERIC(18,2)", () => {
  const base = { companyId: "COMP_02", id: "draft-4", entryDate: "2026-10-27" };

  it("accepts the largest amount and refuses one cent more", () => {
    expect(parseDraftChange({ ...base, amount: "9999999999999999.99" }).ok).toBe(true);
    expect(parseDraftChange({ ...base, amount: "10000000000000000.00" })).toEqual({ ok: false, code: "invalid" });
  });
});
