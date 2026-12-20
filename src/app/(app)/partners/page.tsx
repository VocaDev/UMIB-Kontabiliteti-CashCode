import { CompanyPage } from "@/components/business/data-page";
import { pageMetadata } from "@/components/business/i18n";
import { PartnersScreen } from "@/components/business/partners";
import { PlaceholderPage } from "@/components/shell/placeholder-page";
import { readMode } from "@/components/shell/server";

export const generateMetadata = async () =>
  pageMetadata(await readMode() === "business" ? "partners.title" : "nav.partners");

export default async function PartnersPage({ searchParams }: PageProps<"/partners">) {
  if (!["business", "firm"].includes(await readMode())) return <PlaceholderPage titleKey="nav.partners" />;
  const { edit, partner } = await searchParams;
  return <CompanyPage titleKey="partners.title" render={(context, { t }) =>
    <PartnersScreen context={context} t={t} partnerId={typeof partner === "string" ? partner : undefined}
      editId={typeof edit === "string" ? edit : undefined} />
  } />;
}
