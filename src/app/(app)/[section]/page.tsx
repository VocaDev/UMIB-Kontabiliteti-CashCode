import { notFound } from "next/navigation";

// Every page of the menus has its own folder (nav-config.test.ts checks it), so an address that comes here
// doesn't exist. This route is what keeps the "not found" page inside the app frame.
export default function UnknownPage() {
  notFound();
}
