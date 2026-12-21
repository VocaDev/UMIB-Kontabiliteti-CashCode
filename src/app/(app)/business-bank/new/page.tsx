import { redirect } from "next/navigation";
import { CashEntryScreen } from "@/components/business/bank";
import { pageMetadata } from "@/components/business/i18n";

export const generateMetadata = () => pageMetadata("ledger.plain.titleCash");

// Only ?kind=cash exists for now.
export default async function NewBankEntryPage({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  if ((await searchParams).kind !== "cash") redirect("/business-bank/import");
  return <CashEntryScreen backHref="/business-bank" />;
}
