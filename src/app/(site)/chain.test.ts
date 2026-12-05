
import { describe, expect, it } from "vitest";
import { computeChain } from "./chain";

const entries = [
  { date: "2026-11-01", description: "Rent", cents: 76_700 },
  { date: "2026-11-04", description: "Flour", cents: 230_688 },
  { date: "2026-11-18", description: "Sale", cents: 279_072 },
  { date: "2026-11-27", description: "Internet", cents: 3_500 },
];

describe("public hash chain demo", () => {
  it("hashes the previous hash and the canonical entry fields with SHA-256", async () => {
    const rows = await computeChain(entries);
    expect(rows[0].previousHash).toBe("0".repeat(64));
    expect(rows[0].hash).toBe("7d654314deb0c879d0d7f4e271216dad808b8be5effee8058218d46eb757b69d");
    expect(rows.slice(1).map((row) => row.previousHash)).toEqual(
      rows.slice(0, -1).map((row) => row.hash),
    );
  });

  it("changes every hash from the edited entry onward and restores the original chain", async () => {
    const original = await computeChain(entries);
    const edited = entries.map((entry, index) =>
      index === 1 ? { ...entry, cents: entry.cents + 1 } : entry,
    );
    const changed = await computeChain(edited);
    expect(changed.map((row, index) => row.hash !== original[index].hash)).toEqual(
      [false, true, true, true],
    );
    expect(await computeChain(entries)).toEqual(original);
  });
});
