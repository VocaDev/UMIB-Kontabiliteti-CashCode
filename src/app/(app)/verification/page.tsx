import { BooksByMode } from "@/components/books/shared-url";
import { VerificationScreen, DemoVerificationScreen } from "@/components/books/verification";
import { pageMetadata } from "@/components/business/i18n";

export const generateMetadata = () => pageMetadata("nav.verification");

export default function VerificationPage() {
  return (
    <BooksByMode titleKey="nav.verification" demo={(companyId) => <DemoVerificationScreen companyId={companyId} />}>
      <VerificationScreen />
    </BooksByMode>
  );
}
