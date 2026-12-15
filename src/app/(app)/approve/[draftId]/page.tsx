import { ForModes } from "@/components/books/shared-url";
import { pageMetadata } from "@/components/business/i18n";
import { ApproveDraftScreen } from "@/components/firm/approve-draft";

export const generateMetadata = () => pageMetadata("nav.approve");

export default async function ApproveDraftPage({ params }: { params: Promise<{ draftId: string }> }) {
  const { draftId } = await params;
  return (
    <ForModes modes={["firm"]} titleKey="nav.approve">
      <ApproveDraftScreen draftId={draftId} />
    </ForModes>
  );
}
