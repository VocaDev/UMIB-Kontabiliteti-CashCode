import { ForModes } from "@/components/books/shared-url";
import { VerificationScreen } from "@/components/books/verification";
import { pageMetadata } from "@/components/business/i18n";

export const generateMetadata = () => pageMetadata("nav.verification");

// The client's CEO (owner mode) links here too, but the demo data has only the own business's
// books, not the CEO's company, so owner mode keeps the placeholder for now.
export default function VerificationPage() {
  return (
    <ForModes modes={["business", "firm"]} titleKey="nav.verification" realBooks>
      {(companyId, real) => <VerificationScreen companyId={companyId} real={real} />}
    </ForModes>
  );
}
