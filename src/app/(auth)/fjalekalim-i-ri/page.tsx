import type { Metadata } from "next";
import { translate } from "@/components/shell/messages";
import { readLang } from "@/components/shell/server";
import { createClient } from "@/lib/supabase/server";
import { FORGOT_PATH } from "@/modules/tenancy";
import { AuthHeading, TextLink } from "../auth-ui";
import { ResetForm } from "./reset-form";

export async function generateMetadata(): Promise<Metadata> {
  const lang = await readLang();
  return { title: translate(lang, "app.pageTitle", { page: translate(lang, "auth.reset.pageTitle") }) };
}

// The new password (#66). The reset link in the email signs the user in through
// /auth/confirm and lands here. Without that session the link didn't work.
export default async function ResetPage() {
  const lang = await readLang();
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();

  if (!data?.claims?.sub) {
    return (
      <>
        <AuthHeading title={translate(lang, "auth.reset.expiredTitle")} lede={translate(lang, "auth.reset.expired")} />
        <TextLink href={FORGOT_PATH}>{translate(lang, "auth.reset.again")}</TextLink>
      </>
    );
  }
  return <ResetForm />;
}
