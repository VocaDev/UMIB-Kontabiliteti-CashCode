import { pageMetadata } from "@/components/business/i18n";
import { EquipmentScreen } from "@/components/business/equipment";

// Takes over the placeholder at /equipment (#216).
export const generateMetadata = () => pageMetadata("nav.equipment");

export default function EquipmentPage() {
  return <EquipmentScreen />;
}
