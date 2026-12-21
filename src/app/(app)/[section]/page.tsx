import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { translate } from "@/components/shell/messages";
import { SECTIONS, isSection, menuPages } from "@/components/shell/nav-config";
import { PlaceholderPage } from "@/components/shell/placeholder-page";
import { readLang, readMode } from "@/components/shell/server";

// One route for every menu item until its real page exists. A real page added
// later, such as (app)/journal/page.tsx, takes over its URL automatically.
export async function generateMetadata({ params }: PageProps<"/[section]">): Promise<Metadata> {
  const { section } = await params;
  if (!isSection(section)) return {};
  const lang = await readLang();
  return { title: translate(lang, "app.pageTitle", { page: translate(lang, SECTIONS[section].label) }) };
}

export default async function SectionPage({ params }: PageProps<"/[section]">) {
  const { section } = await params;
  if (!isSection(section)) notFound();
  return <PlaceholderPage restricted={!menuPages(await readMode()).includes(section)} titleKey={SECTIONS[section].label} />;
}
