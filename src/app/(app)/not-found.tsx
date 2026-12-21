import { pageMetadata } from "@/components/business/i18n";
import { NotFoundPage } from "@/components/shell/not-found-page";

export const generateMetadata = () => pageMetadata("state.notFound.title");

// Inside the app frame, for a record that isn't there. An unknown address gets src/app/not-found.tsx.
export default NotFoundPage;
