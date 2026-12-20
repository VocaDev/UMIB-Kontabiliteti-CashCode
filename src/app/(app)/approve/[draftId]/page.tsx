import { ForModes } from "@/components/books/shared-url";
import { pageMetadata } from "@/components/business/i18n";
import { ApproveDraftScreen } from "@/components/firm/approve-draft";

export const generateMetadata = () => pageMetadata("nav.approve");

export default async function ApproveDraftPage({ params, searchParams }: PageProps<"/approve/[draftId]">) {
  const { draftId } = await params;
  const { client } = await searchParams;
  return (
    <ForModes modes={["firm"]} titleKey="nav.approve">
      <ApproveDraftScreen draftId={draftId} clientId={typeof client === "string" ? client : undefined} />
    </ForModes>
  );
}
