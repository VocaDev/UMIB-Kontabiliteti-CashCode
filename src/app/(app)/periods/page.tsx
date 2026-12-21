import { redirect } from "next/navigation";
import { ClientByMode } from "@/components/books/shared-url";
import { pageMetadata } from "@/components/business/i18n";
import { ClientPeriodsScreen } from "@/components/firm/client-month";
import { readMode } from "@/components/shell/server";

export const generateMetadata = () => pageMetadata("nav.periods");

export default async function PeriodsPage() {
  // In "Biznesi im" the same work is on Muaji (#223).
  if (await readMode() === "business") redirect("/month");
  return <ClientByMode titleKey="nav.periods"><ClientPeriodsScreen /></ClientByMode>;
}
