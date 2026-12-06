import { BooksByMode } from "@/components/books/shared-url";
import { VerificationScreen, DemoVerificationScreen } from "@/components/books/verification";
import { pageMetadata } from "@/components/business/i18n";
import { OwnerVerificationScreen } from "@/components/ceo/verification";
import { readMode } from "@/components/shell/server";

export const generateMetadata = () => pageMetadata("nav.verification");

export default async function VerificationPage({ searchParams }: PageProps<"/verification">) {
  if ((await readMode()) === "owner") {
    const { entry } = await searchParams;
    return <OwnerVerificationScreen entry={typeof entry === "string" ? entry : undefined} />;
  }
  return (
    <BooksByMode titleKey="nav.verification" demo={(companyId) => <DemoVerificationScreen companyId={companyId} />}>
      <VerificationScreen />
    </BooksByMode>
  );
}
