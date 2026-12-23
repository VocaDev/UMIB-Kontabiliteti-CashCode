import type { Metadata } from "next";
import { translate } from "@/components/shell/messages";
import { todayInKosovo } from "@/modules/invoices/payment";
import { readLang } from "@/components/shell/server";
import { CompanyForm } from "./company-form";

export async function generateMetadata(): Promise<Metadata> {
  const lang = await readLang();
  return { title: translate(lang, "app.pageTitle", { page: translate(lang, "company.new.pageTitle") }) };
}

// The new company (#154). A signed-in business user with no company lands here after
// sign-in; the proxy sends a signed-out visitor to sign-in first.
export default function NewCompanyPage() {
  return <CompanyForm today={todayInKosovo()} />;
}
