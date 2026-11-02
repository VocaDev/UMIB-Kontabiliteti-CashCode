import type { Metadata } from "next";
import { IBM_Plex_Sans } from "next/font/google";
import { I18nProvider } from "@/components/shell/i18n";
import { PRE_PAINT_SCRIPT } from "@/components/shell/preferences";
import { readLang } from "@/components/shell/server";
import "./globals.css";

const plexSans = IBM_Plex_Sans({
  variable: "--font-plex-sans",
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  title: "Kontix",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const lang = await readLang();
  // The pre-paint script sets data-theme and data-sidebar on <html> before React loads.
  return (
    <html lang={lang} suppressHydrationWarning className={`${plexSans.variable} h-full antialiased`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: PRE_PAINT_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col">
        <I18nProvider initialLang={lang}>{children}</I18nProvider>
      </body>
    </html>
  );
}
