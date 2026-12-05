import { describe, expect, it } from "vitest";
import { vatBook } from "./data";

describe("October VAT sales book", () => {
  it("reconciles the sales book rows with the export totals in cents", () => {
    expect(vatBook.rows.reduce((sum, row) => sum + row.net, 0)).toBe(vatBook.net);
    expect(vatBook.rows.reduce((sum, row) => sum + row.vat, 0)).toBe(vatBook.sales);
    expect(vatBook.net).toBe(691_970);
    expect(vatBook.sales).toBe(82_403);
  });

  it("subtracts purchase VAT from sales VAT in cents", () => {
    expect(vatBook.purchases).toBe(35_322);
    expect(vatBook.sales - vatBook.purchases).toBe(vatBook.due);
    expect(vatBook.due).toBe(47_081);
  });
});
