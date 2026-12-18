import { describe, expect, it } from "vitest";
import { linkReversals, stornoState } from "./storno";

describe("stornoState", () => {
  it("offers Storno to an admin and an accountant on a posted entry", () => {
    expect(stornoState({ source: "manual", reversedBy: null }, "admin")).toBe("available");
    expect(stornoState({ source: "invoice", reversedBy: null }, "accountant")).toBe("available");
  });

  it("disables it, with a reason, for the owner role", () => {
    expect(stornoState({ source: "manual", reversedBy: null }, "owner")).toBe("noRole");
  });

  it("offers nothing on an entry that is already reversed, or that is itself a reversal", () => {
    expect(stornoState({ source: "manual", reversedBy: { id: "r" } }, "admin")).toBe("reversed");
    expect(stornoState({ source: "reversal", reversedBy: null }, "admin")).toBe("isReversal");
    expect(stornoState({ source: "reversal", reversedBy: null }, "owner")).toBe("isReversal");
  });

  it("offers nothing on a year's closing entry, for any role", () => {
    expect(stornoState({ source: "closing", reversedBy: null }, "admin")).toBe("isClosing");
    expect(stornoState({ source: "closing", reversedBy: null }, "accountant")).toBe("isClosing");
    expect(stornoState({ source: "closing", reversedBy: null }, "owner")).toBe("isClosing");
  });
});

describe("linkReversals", () => {
  const entries = [
    { id: "a", entry_no: "RK-2026-0001", reversal_of: null },
    { id: "b", entry_no: "RK-2026-0002", reversal_of: null },
    { id: "r", entry_no: "RK-2026-0003", reversal_of: "a" },
    { id: "s", entry_no: "RK-2026-0004", reversal_of: "z" },
  ];
  const linked = linkReversals(entries, [{ id: "r", entry_no: "RK-2026-0003", reversal_of: "a" }], [{ id: "z", entry_no: "RK-2025-0009" }, { id: "a", entry_no: "RK-2026-0001" }]);

  it("marks the original with the reversal that cancels it", () => {
    expect(linked[0].reversedBy).toEqual({ id: "r", entryNo: "RK-2026-0003" });
    expect(linked[1].reversedBy).toBeNull();
  });

  it("points a reversal back to its original, also one from another month", () => {
    expect(linked[2].reversalOf).toEqual({ id: "a", entryNo: "RK-2026-0001" });
    expect(linked[3].reversalOf).toEqual({ id: "z", entryNo: "RK-2025-0009" });
    expect(linked[0].reversalOf).toBeNull();
  });
});
