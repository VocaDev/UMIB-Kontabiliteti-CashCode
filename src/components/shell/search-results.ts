export type Hit = { label: string; href: string; clientId?: string };
export type Group = { kind: "pages" | "clients" | "partners" | "invoices" | "accounts"; hits: Hit[] };

export function searchTerm(value: unknown) {
  // Only literal words, spaces and identifier separators may enter a PostgREST filter.
  return typeof value === "string" && /^[\p{L}\p{N} ./\-]{1,80}$/u.test(value) ? value.trim() : "";
}

export function group(kind: Group["kind"], hits: Hit[]): Group {
  return { kind, hits: hits.slice(0, 8) };
}
