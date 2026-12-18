import { UsersScreen } from "@/components/admin/users";
import { pageMetadata } from "@/components/business/i18n";
import { parsePage, parseSearch } from "@/modules/admin";

export const generateMetadata = () => pageMetadata("nav.users");

export default async function UsersPage({ searchParams }: PageProps<"/users">) {
  const params = await searchParams;
  return <UsersScreen search={parseSearch(params.q)} page={parsePage(params.page)} />;
}
