import { expect, it, vi } from "vitest";

vi.mock("../tenancy/queries", () => ({ resolveCompany: vi.fn() }));
import { groupInbox } from "./inbox";

it("groups by the verified company ID and leaves out documents from other companies", () => {
  const companies = [{ id: "a", name: "A" }, { id: "b", name: "B" }, { id: "d", name: "D" }];
  const rows = ["b", "c", "a", "b"].map((company_id, index) => ({
    id: String(index), company_id, file_name: "same-name.pdf", status: "waiting" as const,
    created_at: "2026-11-30", drafts: [],
  }));
  expect(groupInbox(companies, rows).map(({ company, documents }) => [company.id, documents.map(({ id }) => id)]))
    .toEqual([["a", ["2"]], ["b", ["0", "3"]]]);
});
