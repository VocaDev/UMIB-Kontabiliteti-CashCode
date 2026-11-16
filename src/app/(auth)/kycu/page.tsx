import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { translate } from "@/components/shell/messages";
import { MODE_COOKIE } from "@/components/shell/preferences";
import { readLang } from "@/components/shell/server";
import { Button } from "@/components/ui";
import { createClient } from "@/lib/supabase/server";
import { homePathFor } from "@/modules/tenancy";
import { signOut } from "@/modules/tenancy/actions";
import { SignInForm } from "./sign-in-form";

export async function generateMetadata(): Promise<Metadata> {
  const lang = await readLang();
  return { title: translate(lang, "app.pageTitle", { page: translate(lang, "auth.pageTitle") }) };
}

// The test sign-in (#76). A signed-in user sees who they are and can sign out.
export default async function SignInPage() {
  const lang = await readLang();
  const t = (key: Parameters<typeof translate>[1], vars?: Record<string, string>) => translate(lang, key, vars);

  const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
  const session = configured ? await (await createClient()).auth.getClaims() : null;
  const email = session?.data?.claims?.email;
  const home = homePathFor((await cookies()).get(MODE_COOKIE)?.value);

  return (
    <main className="flex flex-1 items-center justify-center bg-bg px-4 py-12">
      <div className="w-full max-w-sm rounded-(--r) border border-rule bg-field p-6 shadow-sm">
        <h1 className="text-xl font-semibold text-ink">{t("auth.title")}</h1>
        {email ? (
          <div className="mt-4 flex flex-col gap-4">
            <p className="text-sm text-ink-2">{t("auth.signedInAs", { email })}</p>
            <div className="flex gap-2">
              <Link
                href={home}
                className="inline-flex h-9 items-center rounded-(--r) bg-primary px-3.5 text-sm font-medium text-primary-ink hover:opacity-90"
              >
                {t("auth.open")}
              </Link>
              <form action={signOut}>
                <Button type="submit" variant="ghost">
                  {t("auth.signOut")}
                </Button>
              </form>
            </div>
          </div>
        ) : (
          <>
            <p className="mt-1 mb-6 text-sm text-ink-3">{t("auth.lede")}</p>
            {configured ? <SignInForm /> : <p className="mt-4 text-sm text-ink-2">{t("data.actionUnavailable")}</p>}
          </>
        )}
      </div>
    </main>
  );
}
