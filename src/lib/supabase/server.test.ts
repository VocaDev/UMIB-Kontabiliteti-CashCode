import { beforeEach, expect, it, vi } from "vitest";

// #386: a server action from a tab whose frame shows another company than the one open now is refused
// before it reads or writes.
let jar: Record<string, string>;
let sent: Record<string, string>;
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name in jar ? { value: jar[name] } : undefined), getAll: () => [], set: () => {} }),
  headers: async () => ({ get: (name: string) => sent[name.toLowerCase()] ?? null }),
}));
vi.mock("@supabase/ssr", () => ({ createServerClient: () => ({ ok: true }) }));
const { OtherTabError, createClient } = await import("./server");

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

beforeEach(() => {
  jar = { "kontix-mode": "firm", "kontix-client": B };
  sent = { "next-action": "abc123" };
});

it("refuses an action whose frame shows client A after another tab opened B", async () => {
  sent["x-kontix-frame"] = `firm:${A}`;
  await expect(createClient()).rejects.toBeInstanceOf(OtherTabError);
});

it("lets the action through when the frame shows the open company", async () => {
  sent["x-kontix-frame"] = `firm:${B}`;
  await expect(createClient()).resolves.toEqual({ ok: true });
});

it("doesn't check pages, actions sent from outside the frame, or signing out", async () => {
  sent["x-kontix-frame"] = `firm:${A}`;
  await expect(createClient({ anyTab: true })).resolves.toEqual({ ok: true });
  delete sent["next-action"];
  await expect(createClient()).resolves.toEqual({ ok: true });
  sent = { "next-action": "abc123" };
  await expect(createClient()).resolves.toEqual({ ok: true });
});
