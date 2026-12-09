import { describe, expect, it } from "vitest";
import { bookPlaces, CASE_CODES, isCaseCode, kindOf, SALE_REASONS } from "./cases";

describe("the cases", () => {
  it("name the kind of each VAT code", () => {
    expect(CASE_CODES.map(kindOf)).toEqual(["reverse_charge", "import", "import", "exempt", "exempt", "exempt", "exempt"]);
  });

  it("place a case in ATK's books, with the code for column 4", () => {
    expect(bookPlaces("LSH 28, LB 65")).toEqual([
      { book: "sales", column: "28", id: "6" }, { book: "purchases", column: "65", id: "11" },
    ]);
    expect(bookPlaces("LB 35")).toEqual([{ book: "purchases", column: "35", id: "8" }]);
    expect(bookPlaces("LB 37")).toEqual([{ book: "purchases", column: "37", id: "8" }]);
    expect(bookPlaces("LSH 11")).toEqual([{ book: "sales", column: "11", id: "3" }]);
    expect(bookPlaces("LSH 9")).toEqual([{ book: "sales", column: "9", id: null }]);
  });

  it("give each reason of a sale without VAT its own code", () => {
    expect(SALE_REASONS).toEqual({
      export: "out_export", servicesAbroad: "out_services_abroad", exemptCredit: "out_exempt_credit",
      exemptNoCredit: "out_exempt",
    });
  });

  it("know only the special-case codes", () => {
    expect(CASE_CODES.every(isCaseCode)).toBe(true);
    expect(["in_18", "out_18", "", null].some(isCaseCode)).toBe(false);
  });
});
