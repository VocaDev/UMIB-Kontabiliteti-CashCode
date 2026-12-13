// "Arkëto" (#326, F7): the payment date goes through the same check as the expense form.
import { describe, expect, it, vi } from "vitest";
import { payDateProblem } from "../ledger/open-bills";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("../../modules/invoices", () => ({ recordPayment: vi.fn(), paymentErrorKey: (code: string) => `payment.error.${code}` }));
vi.mock("@/messages/sq.json", async () => ({ default: (await import("../../messages/sq.json")).default }));
vi.mock("@/messages/en.json", async () => ({ default: (await import("../../messages/en.json")).default }));
vi.mock("@/components/ui", async () => await import("../ui"));

const { firstPayDate } = await import("./collect-payment");
const { checkPostingDate } = await import("../ui/postingDate");

// Today is 29 November 2026: November is open, October sealed, December is the next month.
const posting = { today: "2026-11-29", openMonths: ["2026-11"], sealedMonths: [{ month: "2026-10", sealedBy: "" }] };

describe("the Arkëto date (F7)", () => {
  it("opens on today, or on the invoice's date when that is later", () => {
    expect(firstPayDate(posting, "2026-11-10")).toEqual({ kind: "ok", date: "2026-11-29" });
    expect(firstPayDate(posting, "2026-12-05")).toEqual({ kind: "future", date: "2026-12-05", month: "2026-12" });
  });

  it("warns for a date in the next month and still allows it, like the expense form", () => {
    const check = checkPostingDate("03.12.2026", posting);
    expect(check.kind).toBe("future");
    expect(payDateProblem(check, "2026-11-10")).toBeNull();
  });

  it("blocks a later year, a month further ahead and a sealed month before anything is posted", () => {
    for (const typed of ["29.11.2027", "15.01.2027", "20.10.2026"]) {
      expect(payDateProblem(checkPostingDate(typed, posting), "2026-10-01")).toBe("date");
    }
    expect(checkPostingDate("29.11.2027", posting)).toEqual({ kind: "wrongYear", date: "2027-11-29", suggestion: "2026-11-29" });
  });

  it("blocks a date before the invoice's own date", () => {
    expect(payDateProblem(checkPostingDate("05.11.2026", posting), "2026-11-10")).toBe("beforeIssue");
  });
});
