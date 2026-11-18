import type { Metadata } from "next";
import { translate } from "@/components/shell/messages";
import { readLang } from "@/components/shell/server";
import { parseAccountType } from "@/modules/tenancy";
import { SignUpForm } from "./sign-up-form";

export async function generateMetadata(): Promise<Metadata> {
  const lang = await readLang();
  return { title: translate(lang, "app.pageTitle", { page: translate(lang, "auth.signUp.pageTitle") }) };
}

// Sign-up (#66). The website's two buttons open it with ?mode=accountant or
// ?mode=business, so the choice is already made.
export default async function SignUpPage({ searchParams }: PageProps<"/regjistrohu">) {
  const { mode } = await searchParams;
  return <SignUpForm mode={parseAccountType(mode)} />;
}
