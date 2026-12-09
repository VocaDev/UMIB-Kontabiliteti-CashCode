import type { Metadata } from "next";
import { translate, type MessageKey } from "@/components/shell/messages";
import { readLang } from "@/components/shell/server";
import { createClient } from "@/lib/supabase/server";
import { signOut } from "@/modules/tenancy/actions";
import { previewInvitation } from "@/modules/tenancy/accept";
import { inviteErrorKey } from "@/modules/tenancy/invitations";
import { AuthHeading } from "../../auth-ui";
import { AcceptButton } from "./accept-button";

export async function generateMetadata(): Promise<Metadata> {
  const lang = await readLang();
  return { title: translate(lang, "app.pageTitle", { page: translate(lang, "invite.accept.pageTitle") }), robots: { index: false } };
}

// The accept page of an invitation (#234), /ftesa/{token}. A signed-out visitor is sent to sign in (or sign
// up) by src/proxy.ts and comes back to this link. The page shows the company and the role; accepting adds
// the membership, and the person goes to that company's home. A link that is used, expired or revoked,
// or meant for another email, says so in one plain message.
export default async function AcceptPage({ params }: PageProps<"/ftesa/[token]">) {
  const { token } = await params;
  const lang = await readLang();
  const t = (key: MessageKey, vars?: Record<string, string>) => translate(lang, key, vars);
  const preview = await previewInvitation(await createClient(), token);

  if (!preview.ok) {
    return (
      <>
        <AuthHeading title={t("invite.accept.problem")} lede={t(inviteErrorKey(preview.code))} />
        {preview.code === "wrongEmail" && (
          <form action={signOut}>
            <button type="submit" className="min-h-11 text-sm font-medium text-link underline underline-offset-4">
              {t("auth.signOut")}
            </button>
          </form>
        )}
      </>
    );
  }
  return (
    <>
      <AuthHeading
        title={t("invite.accept.title", { company: preview.companyName })}
        lede={t(preview.role === "owner" ? "invite.accept.asOwner" : "invite.accept.asAccountant")}
      />
      <AcceptButton token={token} />
    </>
  );
}
