// The error codes of the Pajisjet actions (#216), each with a message in sq.json and en.json.
export const ASSET_ERROR_CODES = [
  "signedOut", "invalid", "notAllowed", "notFound", "wrongAccount", "locked", "alreadyPosted", "sealed", "nothingToPost",
  "failed", "saleInvalid", "saleAccount", "saleSealed", "alreadyDisposed", "postEarlier", "postedLater",
] as const;
export type AssetErrorCode = (typeof ASSET_ERROR_CODES)[number];

export function assetErrorKey(code: AssetErrorCode) {
  return `assets.error.${code}` as const;
}

const kxCode = (error: { message?: string } | null | undefined) => /\bKX\d{3}\b/.exec(error?.message ?? "")?.[0];

// post_depreciation's codes; anything else (KX001, a lost connection) is "failed".
const POST_CODES: Record<string, AssetErrorCode> = {
  KX003: "wrongAccount", KX004: "sealed", KX006: "notAllowed", KX007: "nothingToPost", KX010: "alreadyPosted",
};

export function fromPostError(error: { message?: string } | null | undefined): AssetErrorCode {
  const found = kxCode(error);
  return (found && POST_CODES[found]) || "failed";
}

// dispose_asset's codes (#233). KX005 is a date in a month the company doesn't have.
const DISPOSE_CODES: Record<string, AssetErrorCode> = {
  KX003: "saleAccount", KX004: "saleSealed", KX005: "saleInvalid", KX006: "notAllowed", KX007: "saleInvalid",
  KX010: "alreadyDisposed", KX027: "postEarlier", KX028: "postedLater",
};

export function fromDisposeError(error: { message?: string } | null | undefined): AssetErrorCode {
  const found = kxCode(error);
  return (found && DISPOSE_CODES[found]) || "failed";
}

/**
 * Writing an asset: RLS refuses the owner (42501), a check constraint (23514) is a bad input the schema let
 * through, KX003 an account of the wrong type, KX010 a change to the amounts of an asset already depreciated.
 */
export function fromWriteError(error: { code?: string; message?: string } | null | undefined): AssetErrorCode {
  const found = kxCode(error);
  if (found === "KX003") return "wrongAccount";
  if (found === "KX010") return "locked";
  return error?.code === "42501" ? "notAllowed" : error?.code === "23514" ? "invalid" : "failed";
}
