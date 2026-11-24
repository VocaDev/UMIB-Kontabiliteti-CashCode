import { describe, expect, it } from "vitest";
import { parseNewDocument, parseTarget, parseUploadRequest } from "./schema";

const upload = { companyId: "11111111-1111-4111-8111-111111111111", fileName: "fatura.pdf", mimeType: "application/pdf", sizeBytes: 2048 };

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
    expect(parseTarget({ companyId: "11111111-1111-4111-8111-111111111111", id: "33333333-3333-4333-8333-333333333333" }).ok).toBe(true);
    expect(parseTarget({ companyId: "11111111-1111-4111-8111-111111111111", id: "draft-4" }).ok).toBe(false);
    expect(parseTarget({ companyId: "11111111-1111-4111-8111-111111111111", id: "x'; drop" }).ok).toBe(false);
  });
});

describe("parseNewDocument", () => {
  const doc = { companyId: "11111111-1111-4111-8111-111111111111", id: "6f1c2a9e-0b7d-4a51-9a0e-3c5d2b1f4e88", fileName: " fatura.pdf ", fileSha256: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" };
  it("takes the id from step 1, the name and the file's SHA-256 in lower case", () => {
    expect(parseNewDocument(doc)).toEqual({ ok: true, data: { ...doc, fileName: "fatura.pdf", fileSha256: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" } });
  });
  it("refuses a bad id, an empty name or a hash that isn't 64 hex characters", () => {
    expect(parseNewDocument({ ...doc, id: "../x" })).toEqual({ ok: false, code: "invalid" });
    expect(parseNewDocument({ ...doc, fileName: "  " })).toEqual({ ok: false, code: "invalid" });
    expect(parseNewDocument({ ...doc, fileSha256: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa0" })).toEqual({ ok: false, code: "invalid" });
    expect(parseNewDocument({ ...doc, fileSha256: "gggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggg" })).toEqual({ ok: false, code: "invalid" });
  });
});
