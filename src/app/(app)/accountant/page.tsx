import { AccountantScreen } from "@/components/business/accountant";
import { pageMetadata } from "@/components/business/i18n";

// The plan (2.1) renames the page; the menu item keeps its short name.
export const generateMetadata = () => pageMetadata("business.accountant.title");

export default async function AccountantPage({ searchParams }: PageProps<"/accountant">) {
  const { backup } = await searchParams;
  return <AccountantScreen backup={typeof backup === "string" ? backup : undefined} />;
}
