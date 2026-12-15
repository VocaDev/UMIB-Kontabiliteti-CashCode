import { pageMetadata } from "@/components/business/i18n";
import { PayrollScreen } from "@/components/business/payroll";

// Takes over the placeholder at /salaries (#215).
export const generateMetadata = () => pageMetadata("nav.salaries");

export default function SalariesPage() {
  return <PayrollScreen />;
}
