import { ForModes } from "@/components/books/shared-url";
import { pageMetadata } from "@/components/business/i18n";
import { ApproveChangeScreen } from "@/components/firm/approve-draft";

export const generateMetadata = () => pageMetadata("business.documents.change.title");

export default async function ApproveChangePage({ params }: PageProps<"/approve/[draftId]/change">) {
  const { draftId } = await params;
  return (
    <ForModes modes={["firm"]} titleKey="business.documents.change.title">
      <ApproveChangeScreen draftId={draftId} />
    </ForModes>
  );
}
