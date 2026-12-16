import { ForModes } from "@/components/books/shared-url";
import { pageMetadata } from "@/components/business/i18n";
import { ApproveScreen } from "@/components/firm/approve";

export const generateMetadata = () => pageMetadata("nav.approve");

export default async function ApprovePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { client } = await searchParams;
  return (
    <ForModes modes={["firm"]} titleKey="nav.approve">
      <ApproveScreen clientId={typeof client === "string" ? client : undefined} />
    </ForModes>
  );
}
