import { redirect } from "next/navigation";
import { BankImportScreen } from "@/components/io/import-screens";
import { pageMetadata } from "@/components/business/i18n";
import { readMode } from "@/components/shell/server";

export const generateMetadata = () => pageMetadata("io.title.bank_statement");

export default async function BankImportPage() {
  // Import dhe eksport links here in both modes; the accountant's own page goes back to Banka dhe arka (#237).
  if (await readMode() === "firm") redirect("/bank/import");
  return <BankImportScreen />;
}
