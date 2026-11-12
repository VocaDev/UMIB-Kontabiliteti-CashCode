import { ExpensesScreen } from "@/components/business/expenses";
import { pageMetadata } from "@/components/business/i18n";

export const generateMetadata = () => pageMetadata("nav.expenses");

export default function ExpensesPage() {
  return <ExpensesScreen />;
}
