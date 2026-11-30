// Browser-side checks for an uploaded document (notes/improvement-plan.md, 1.3).
// The server checks again, and checks the 10-page limit of a PDF.

export const UPLOAD_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"] as const;
export const UPLOAD_MAX_BYTES = 10 * 1024 * 1024;

const EXTENSIONS: Record<string, (typeof UPLOAD_TYPES)[number]> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  pdf: "application/pdf",
};

export type UploadProblem = "type" | "size" | "empty";

/** The file's type. Some phones send none, so the extension decides then. */
export function resolveUploadType(file: { name: string; type: string }): string {
  return file.type || EXTENSIONS[file.name.split(".").pop()?.toLowerCase() ?? ""] || "";
}

/** Returns what is wrong with the file, or null when it can be sent. */
export function checkUploadFile(file: { name: string; type: string; size: number }): UploadProblem | null {
  if (!(UPLOAD_TYPES as readonly string[]).includes(resolveUploadType(file))) return "type";
  if (file.size === 0) return "empty";
  if (file.size > UPLOAD_MAX_BYTES) return "size";
  return null;
}

/** How many first bytes sniffUploadType needs. */
export const SNIFF_BYTES = 12;

const startsWith = (bytes: Uint8Array, sig: number[], at = 0) => sig.every((b, i) => bytes[at + i] === b);
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

/**
 * The real type, read from the file's first bytes, or null when it is none of the four.
 * The name and the browser's type can lie: a renamed .exe is still not a PDF.
 */
export function sniffUploadType(bytes: Uint8Array): (typeof UPLOAD_TYPES)[number] | null {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (startsWith(bytes, ascii("RIFF")) && startsWith(bytes, ascii("WEBP"), 8)) return "image/webp";
  if (startsWith(bytes, ascii("%PDF-"))) return "application/pdf";
  return null;
}

/** "2,4 MB" or "830 KB", for showing the chosen file. */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}

/** The file's SHA-256 as 64 lowercase hex characters (documents.file_sha256). Web Crypto, in the browser or on the server. */
export async function sha256Hex(data: ArrayBuffer | Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  return Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("");
}
