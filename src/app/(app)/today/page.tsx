import { ForModes } from "@/components/books/shared-url";
import { pageMetadata } from "@/components/business/i18n";
import { TodayScreen } from "@/components/firm/today";

export const generateMetadata = () => pageMetadata("nav.today");

export default function TodayPage() {
  return (
    <ForModes modes={["firm"]} titleKey="nav.today">
      <TodayScreen />
    </ForModes>
  );
}
