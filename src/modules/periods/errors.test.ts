import { describe, expect, it } from "vitest";
import en from "../../messages/en.json";
import sq from "../../messages/sq.json";
import { CLOSE_YEAR_ERROR_KEYS, closeYearErrorCode, REPORT_ERROR_KEYS, reportErrorCode, SEAL_ERROR_KEYS, sealErrorCode } from "./errors";

// list of valid database error codes
const DB_CODES = ["KX004", "KX006", "KX008", "KX009", "KX016", "KX026"] as const;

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
      "KX026",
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

describe("closeYearErrorCode", () => {
  it.each(["KX004", "KX006", "KX007", "KX008", "KX010", "KX017", "KX024"] as const)("passes on %s", (code) => {
    expect(closeYearErrorCode({ message: code })).toBe(code);
  });

  it("turns anything else into failed", () => {
    for (const message of ["KX026", "KX024 ", "kx024", "KX024: VAT", ""]) expect(closeYearErrorCode({ message })).toBe("failed");
    expect(closeYearErrorCode({})).toBe("failed");
  });

  it("has a message in Albanian and English for every code", () => {
    for (const key of Object.values(CLOSE_YEAR_ERROR_KEYS)) {
      expect(sq[key as keyof typeof sq]).toBeTruthy();
      expect(en[key as keyof typeof en]).toBeTruthy();
    }
  });
});

describe("reportErrorCode", () => {
  it.each(["KX006", "KX007", "KX010", "KX022", "KX023"] as const)("passes on %s", (code) => {
    expect(reportErrorCode({ message: code })).toBe(code);
  });

  it("turns anything else into failed", () => {
    for (const message of ["KX004", "KX022 ", "kx022", "KX022: not sealed", ""]) expect(reportErrorCode({ message })).toBe("failed");
    expect(reportErrorCode({})).toBe("failed");
  });

  it("has a message in Albanian and English for every code", () => {
    for (const key of Object.values(REPORT_ERROR_KEYS)) {
      expect(sq[key as keyof typeof sq]).toBeTruthy();
      expect(en[key as keyof typeof en]).toBeTruthy();
    }
    expect(sq["period.report.error.KX022"]).toBe("Muaji nuk është mbyllur ende. Vuloseni muajin para se ta dërgoni raportin.");
    expect(en["period.report.error.KX010"]).toBe("This month's report has already been sent.");
  });
});
