import { createClient } from "../../lib/supabase/client";
import { useT } from "../shell/i18n";
import { errorMessageKey, type LedgerErrorCode } from "../../modules/ledger/errors";

// An expired session can redirect a server action before it returns its typed result.
// Only a confirmed missing session changes the message. Never retry a financial write here.
export async function saveError(code: LedgerErrorCode): Promise<LedgerErrorCode> {
  if (code !== "failed") return code;
  try {
    const { data, error } = await createClient().auth.getSession();
    if (!error && !data.session) return "signedOut";
  } catch {
    // A network or configuration problem is still a generic failure.
  }
  return code;
}

export function SaveError({ code }: { code: LedgerErrorCode }) {
  const t = useT();
  if (code !== "signedOut") return <>{t(errorMessageKey(code))}</>;
  return (
    <>
      {t("ledger.sessionEnded")}{" "}
      <a className="underline" href="/kycu" target="_blank" rel="noopener noreferrer">{t("auth.signIn.title")}</a>
    </>
  );
}
