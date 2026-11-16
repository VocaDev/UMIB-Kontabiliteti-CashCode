import { describe, expect, it } from "vitest";
import { UPLOAD_MAX_BYTES, checkUploadFile, formatFileSize, resolveUploadType } from "./uploadCheck";

const file = (name: string, type: string, size = 1000) => ({ name, type, size });

describe("checkUploadFile", () => {
  it.each([
    ["fatura.jpg", "image/jpeg"],
    ["fatura.png", "image/png"],
    ["fatura.webp", "image/webp"],
    ["fatura.pdf", "application/pdf"],
  ])("accepts %s", (name, type) => {
    expect(checkUploadFile(file(name, type))).toBeNull();
  });

  it.each([
    ["fatura.heic", "image/heic"],
    ["fatura.gif", "image/gif"],
    ["fatura.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
    ["fatura.xlsx", ""],
    ["fatura", ""],
  ])("rejects the type of %s", (name, type) => {
    expect(checkUploadFile(file(name, type))).toBe("type");
  });

  it("falls back to the extension when the phone sends no type", () => {
    expect(checkUploadFile(file("IMG_0042.JPG", ""))).toBeNull();
  });

  it("trusts the type over a renamed extension", () => {
    expect(checkUploadFile(file("fatura.pdf", "application/zip"))).toBe("type");
  });

  it("accepts exactly 10 MB and rejects one byte more", () => {
    expect(checkUploadFile(file("a.pdf", "application/pdf", UPLOAD_MAX_BYTES))).toBeNull();
    expect(checkUploadFile(file("a.pdf", "application/pdf", UPLOAD_MAX_BYTES + 1))).toBe("size");
  });

  it("rejects an empty file", () => {
    expect(checkUploadFile(file("a.png", "image/png", 0))).toBe("empty");
  });
});

describe("formatFileSize", () => {
  it("shows KB and MB with a decimal comma", () => {
    expect(formatFileSize(850_000)).toBe("830 KB");
    expect(formatFileSize(2.4 * 1024 * 1024)).toBe("2,4 MB");
  });
});

describe("resolveUploadType", () => {
  it("keeps the browser's type, or reads it from the extension", () => {
    expect(resolveUploadType({ name: "a.pdf", type: "application/pdf" })).toBe("application/pdf");
    expect(resolveUploadType({ name: "IMG_1.JPEG", type: "" })).toBe("image/jpeg");
    expect(resolveUploadType({ name: "notes.txt", type: "" })).toBe("");
  });
});
