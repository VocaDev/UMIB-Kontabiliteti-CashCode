import type { ReactNode } from "react";
import { IBM_Plex_Mono } from "next/font/google";
import "./site.css";

const plexMono = IBM_Plex_Mono({
  variable: "--font-plex-mono",
  subsets: ["latin"],
  weight: "400",
  preload: false,
});

export default function SiteLayout({ children }: { children: ReactNode }) {
  return <div className={`kontix-site ${plexMono.variable}`}>{children}</div>;
}
