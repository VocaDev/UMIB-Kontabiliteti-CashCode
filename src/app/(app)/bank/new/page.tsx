import { notFound } from "next/navigation";
import { CashEntryScreen } from "@/components/business/bank";
import { pageMetadata } from "@/components/business/i18n";
import { ClientBankPage } from "@/components/firm/bank";

export const generateMetadata = () => pageMetadata("ledger.plain.titleCash");

export default async function NewClientCashPage({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  if ((await searchParams).kind !== "cash") notFound();
  return <ClientBankPage titleKey="ledger.plain.titleCash" ownBusiness="/business-bank/new?kind=cash"><CashEntryScreen backHref="/bank" /></ClientBankPage>;
}
