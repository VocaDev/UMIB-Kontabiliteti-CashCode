import type { Metadata } from "next";
import { translate } from "@/components/shell/messages";
import { readLang } from "@/components/shell/server";
import { safeNext } from "@/modules/tenancy";
import { AuthHeading } from "../auth-ui";
import { SignInForm } from "./sign-in-form";

export async function generateMetadata(): Promise<Metadata> {
  const lang = await readLang();
  return { title: translate(lang, "app.pageTitle", { page: translate(lang, "auth.signIn.pageTitle") }) };
}

// Sign-in (#66). A signed-in user never sees it: src/proxy.ts sends them home.
// ?next= is the app page the user tried to open; ?link=failed comes from an email link.
export default async function SignInPage({ searchParams }: PageProps<"/kycu">) {
  const lang = await readLang();
  const params = await searchParams;
  const next = safeNext(params.next);

  return (
    <>
      <AuthHeading title={translate(lang, "auth.signIn.title")} lede={translate(lang, "auth.signIn.lede")} />
      {params.link === "failed" && (
        <p role="status" className="mb-6 rounded-(--r) bg-warn-bg px-3.5 py-3 text-sm text-warn">
          {translate(lang, "auth.err.linkFailed")}
        </p>
      )}
      <SignInForm next={next} />
    </>
  );
}
