import { redirect } from "next/navigation";
import { HOME } from "@/components/shell/nav-config";
import { readMode } from "@/components/shell/server";

// "/" opens the home page of the current user mode.
export default async function Home() {
  redirect(`/${HOME[await readMode()]}`);
}
