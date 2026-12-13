import { describe, expect, it } from "vitest";
import en from "../../messages/en.json";
import sq from "../../messages/sq.json";
import { SEAL_ERROR_KEYS, sealErrorCode } from "./errors";

// list of valid database error codes
const DB_CODES = ["KX004", "KX006", "KX008", "KX009", "KX016"] as const;

describe("sealErrorCode", () => {
  // 1. Valid codes return themselves
  it.each(DB_CODES)("returns %s for message %s", (code) => {
    expect(sealErrorCode({ message: code })).toBe(code);
  });

  // 2. Unknown codes become failed
  it("unknown code maps to failed", () => {
    expect(sealErrorCode({ message: "KX999" })).toBe("failed");
    expect(sealErrorCode({ message: "KX001" })).toBe("failed");
  });

  // 3. Full messages that are not exactly the code
  it("full or malformed messages map to failed", () => {
    expect(sealErrorCode({ message: "KX004: already sealed" })).toBe("failed");
    expect(sealErrorCode({ message: " KX004" })).toBe("failed");
    expect(sealErrorCode({ message: "kx004" })).toBe("failed");
  });

  // 4. Missing or unrelated text
  it("missing or unrelated text maps to failed", () => {
    expect(sealErrorCode({})).toBe("failed");
    expect(sealErrorCode({ message: "" })).toBe("failed");
    expect(
      sealErrorCode({ message: "permission denied for table periods" })
    ).toBe("failed");
  });

  // 5. Local codes are never returned
  it("local codes are not returned", () => {
    expect(sealErrorCode({ message: "signedOut" })).toBe("failed");
    expect(sealErrorCode({ message: "invalid" })).toBe("failed");
  });
});

describe("SEAL_ERROR_KEYS", () => {
  // 1. Keys exist and are sorted correctly
  it("has all expected keys", () => {
    const expected = [
      "KX004",
      "KX006",
      "KX008",
      "KX009",
      "KX016",
      "failed",
      "invalid",
      "signedOut",
    ];
    expect(Object.keys(SEAL_ERROR_KEYS).sort()).toEqual(expected);
  });

  // 2. Specific key values
  it("has correct message keys for specific codes", () => {
    expect(SEAL_ERROR_KEYS.KX004).toBe("period.seal.error.KX004");
    expect(SEAL_ERROR_KEYS.KX016).toBe("errors.KX016");
    expect(SEAL_ERROR_KEYS.failed).toBe("ledger.error.failed");
  });

  // 3. All values are present in both language files
  it("all message keys exist in language files", () => {
    Object.values(SEAL_ERROR_KEYS).forEach((key) => {
      expect(Object.keys(en)).toContain(key);
      expect(Object.keys(sq)).toContain(key);
    });
  });
});
