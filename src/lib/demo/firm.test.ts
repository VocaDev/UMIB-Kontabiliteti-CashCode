import { describe, expect, it } from "vitest";
import { CLIENTS } from "../../components/shell/mock-data";
import { booksCompanyOf, daysBetween, getBankSummary, getCompany, getFirmClient, getFirmClients, needsAction, DEMO_PERIOD } from "./index";

describe("the freelance accountant's clients (#129)", () => {
  it("has a status for every client of the shell, each on the books of a seed company", async () => {
    const clients = await getFirmClients();
    expect(clients.map((c) => c.id)).toEqual(CLIENTS.map((c) => c.id));
    for (const client of clients) expect(await getCompany(client.booksCompanyId)).not.toBeNull();
  });

  it("counts what needs attention from the client's books, so the list and the pages agree", async () => {
    for (const client of await getFirmClients()) {
      const bank = await getBankSummary(client.booksCompanyId, DEMO_PERIOD);
      expect(client.unreconciled).toBe(bank.unmatched.length);
      expect(client.bankDifference).toBe(bank.unexplained);
    }
  });

  it("asks for action on the clients whose VAT is not filed and is due within three days", async () => {
    const due = (await getFirmClients()).filter(needsAction).map((c) => c.id);
    expect(due).toEqual(["fd", "mf", "ku"]);
  });

  it("finds a client by id and nobody else", async () => {
    expect((await getFirmClient("ku"))?.id).toBe("ku");
    expect(await getFirmClient("nobody")).toBeNull();
    expect(booksCompanyOf("nobody")).toBe("COMP_02");
  });

  it("counts days between ISO dates", () => {
    expect(daysBetween("2026-11-18", "2026-11-20")).toBe(2);
    expect(daysBetween("2026-11-20", "2026-11-18")).toBe(-2);
    expect(daysBetween("2026-11-18", "2026-12-16")).toBe(28);
  });
});
