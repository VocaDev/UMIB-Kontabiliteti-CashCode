import { describe, expect, it } from "vitest";
import { UPLOAD_MAX_BYTES, checkUploadFile, formatFileSize, resolveUploadType, sha256Hex, sniffUploadType } from "./uploadCheck";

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

describe("sniffUploadType", () => {
  const bytes = (...parts: (number[] | string)[]) =>
    new Uint8Array(parts.flatMap((p) => (typeof p === "string" ? [...p].map((c) => c.charCodeAt(0)) : p)));

  it.each([
    ["JPEG", bytes([0xff, 0xd8, 0xff, 0xe0]), "image/jpeg"],
    ["PNG", bytes([0x89], "PNG", [0x0d, 0x0a, 0x1a, 0x0a]), "image/png"],
    ["WebP", bytes("RIFF", [0x24, 0x00, 0x00, 0x00], "WEBPVP8 "), "image/webp"],
    ["PDF", bytes("%PDF-1.7"), "application/pdf"],
  ])("recognises a real %s", (_name, head, type) => {
    expect(sniffUploadType(head)).toBe(type);
  });

  it.each([
    ["a program renamed to .pdf", bytes("MZ", [0x90, 0x00])],
    ["a ZIP or .docx", bytes("PK", [0x03, 0x04])],
    ["a GIF", bytes("GIF89a")],
    ["a RIFF that isn't WebP (WAV)", bytes("RIFF", [0, 0, 0, 0], "WAVE")],
    ["plain text", bytes("Fatura nr. 12")],
    ["an empty file", new Uint8Array()],
  ])("rejects %s", (_name, head) => {
    expect(sniffUploadType(head)).toBeNull();
  });
});

describe("sha256Hex", () => {
  it("gives the 64 hex characters the documents table checks", async () => {
    expect(await sha256Hex(new TextEncoder().encode("abc"))).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(await sha256Hex(new Uint8Array(0))).toMatch(/^[0-9a-f]{64}$/);
  });
});
