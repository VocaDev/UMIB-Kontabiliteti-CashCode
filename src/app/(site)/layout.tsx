import type { ReactNode } from "react";
import { IBM_Plex_Mono, Schibsted_Grotesk } from "next/font/google";
import "./site.css";

const plexMono = IBM_Plex_Mono({
  variable: "--font-plex-mono",
  subsets: ["latin"],
  weight: "400",
  preload: false,
});

// The I in "AI" has bars in this typeface, so it never reads as "Al".
const schibsted = Schibsted_Grotesk({
  variable: "--font-schibsted",
  subsets: ["latin", "latin-ext"],
});

export default function SiteLayout({ children }: { children: ReactNode }) {
  return <div className={`kontix-site ${plexMono.variable} ${schibsted.variable}`}>{children}</div>;
}
