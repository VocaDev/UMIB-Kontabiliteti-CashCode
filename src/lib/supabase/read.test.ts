import { describe, expect, it } from "vitest";
import { readRows } from "./read";

describe("readRows", () => {
  it("keeps totals complete beyond one API page", async () => {
    const rows = Array.from({ length: 1001 }, (_, index) => index);
    const result = await readRows(async (from, to) => ({ data: rows.slice(from, to + 1), error: null }));
    expect(result).toEqual(rows);
  });

  it("returns a successful empty page", async () => {
    expect(await readRows(async () => ({ data: [], error: null }))).toEqual([]);
  });

  it("does not return partial rows when a later database read fails", async () => {
    const error = new Error("database read failed");
    const first = { data: Array.from({ length: 500 }, (_, index) => index), error: null };
    await expect(readRows(async (from) => from === 0 ? first : { data: null, error })).rejects.toBe(error);
  });
});
