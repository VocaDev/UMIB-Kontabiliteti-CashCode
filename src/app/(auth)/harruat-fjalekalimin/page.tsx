import type { Metadata } from "next";
import { translate } from "@/components/shell/messages";
import { readLang } from "@/components/shell/server";
import { ForgotForm } from "./forgot-form";

export async function generateMetadata(): Promise<Metadata> {
  const lang = await readLang();
  return { title: translate(lang, "app.pageTitle", { page: translate(lang, "auth.forgot.pageTitle") }) };
}

// Forgotten password (#66): sends the link to the reset page.
export default function ForgotPage() {
  return <ForgotForm />;
}
