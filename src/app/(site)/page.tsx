import type { Metadata } from "next";
import { sq } from "@/messages/sq";
import { SiteHome } from "./SiteHome";

export const metadata: Metadata = {
  title: sq.meta.homeTitle,
  description: sq.meta.homeDescription,
  openGraph: { title: sq.meta.homeTitle, description: sq.meta.homeDescription, type: "website" },
};

export default function HomePage() {
  return <SiteHome />;
}
