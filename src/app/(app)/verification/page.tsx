import { BooksByMode } from "@/components/books/shared-url";
import { VerificationScreen, DemoVerificationScreen } from "@/components/books/verification";
import { pageMetadata } from "@/components/business/i18n";
import { readMode } from "@/components/shell/server";

export const generateMetadata = () => pageMetadata("nav.verification");

export default async function VerificationPage() {
  if ((await readMode()) === "owner") return <VerificationScreen />;
  return (
    <BooksByMode titleKey="nav.verification" demo={(companyId) => <DemoVerificationScreen companyId={companyId} />}>
      <VerificationScreen />
    </BooksByMode>
  );
}
