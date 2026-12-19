// Who sees "Po" on an AI draft (#214): every role of the company, the owner too, as post_draft allows.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CompanyContext } from "../tenancy/queries";

const store = { listDocuments: vi.fn(async () => []), listQuestions: vi.fn(async () => []) };
vi.mock("./store", () => ({ store }));

const { getDocumentsPage } = await import("./queries");
const page = (role: string) =>
  getDocumentsPage({ company: { id: "c1" } as CompanyContext["company"], role: role as CompanyContext["role"] });

describe("getDocumentsPage", () => {
  beforeEach(() => vi.clearAllMocks());

  it.each(["admin", "accountant", "owner"])("gives %s the drafts with \"Po\"", async (role) => {
    expect((await page(role)).canPost).toBe(true);
    expect(store.listQuestions).toHaveBeenCalledWith("c1");
  });

  it("gives no \"Po\" to a role it doesn't know", async () => {
    expect((await page("auditor")).canPost).toBe(false);
  });
});
