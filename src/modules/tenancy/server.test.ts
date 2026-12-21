import { expect, it, vi } from "vitest";

// Next.js provides "server-only" when it builds; Vitest runs the files on their own.
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: vi.fn(), headers: vi.fn() }));

const queries = await import("./queries");

it("gives the server code its own entry point", async () => {
  const server = await import("./server");
  expect(server.resolveCompany).toBe(queries.resolveCompany);
});

it("keeps the entry point of the forms free of server code", async () => {
  expect(Object.keys(await import("./index")).filter((name) => name in queries)).toEqual([]);
});
