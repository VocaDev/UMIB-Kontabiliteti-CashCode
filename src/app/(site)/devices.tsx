import Image from "next/image";
import type { ReactNode } from "react";
import type { Lang } from "@/components/shell/messages";
import type { Shot } from "./data";

// The phone and the computer are drawn with CSS, in units of their own width, so they stay sharp at any size.

/** The clock, the signal, the network and the battery. */
function StatusBar() {
  return (
    <span className="site-status">
      <span>9:41</span>
      <svg viewBox="0 0 78 14" aria-hidden="true">
        <path d="M0 9h3v4H0zM5 6.5h3V13H5zM10 3.6h3V13h-3zM15 .8h3V13h-3z" />
        <path d="M33 1.2c3 0 5.7 1.1 7.7 3l-1.6 1.700a8.7 8.7 0 0 0-12.2 0L25.3 4.200a11 11 0 0 1 7.7-3Zm0 4.300c1.8 0 3.4.7 4.6 1.800L36 9a4.3 4.3 0 0 0-6 0l-1.6-1.700A6.6 6.6 0 0 1 33 5.500Zm0 4.200c.8 0 1.4.3 1.9.8L33 12.800l-1.9-2.300c.5-.5 1.1-.8 1.9-.8Z" />
        <rect x="48.5" y="1" width="24" height="11.5" rx="3.6" fill="none" stroke="currentColor" opacity=".45" />
        <rect x="50.3" y="2.8" width="20.4" height="7.9" rx="2" /><path d="M74 4.800v4c.9-.3 1.5-1.1 1.5-2s-.6-1.7-1.5-2Z" opacity=".5" />
      </svg>
    </span>
  );
}

function Handset({ children }: { children: ReactNode }) {
  return (
    <span className="site-handset">
      <span className="site-handset-keys" />
      <span className="site-handset-body"><span className="site-handset-screen">{children}<span className="site-island" /></span></span>
    </span>
  );
}

/** A phone screen of the app, open in the phone's browser. */
export function PhoneShot({ name, lang, alt }: { name: Shot; lang: Lang; alt: string }) {
  return (
    <Handset>
      <StatusBar />
      <Image src={`/site/img/shot-${name}-${lang}-light-phone.webp`} alt={alt} width={780} height={1400} sizes="300px" />
      <span className="site-address" aria-hidden="true"><span>Kontix</span></span>
      <span className="site-home" />
    </Handset>
  );
}

/** The phone's camera, pointed at the bill. The yellow outline follows the paper in the photo. */
export function Camera() {
  return (
    <Handset>
      <StatusBar />
      <span className="site-finder">
        <Image src="/site/img/photo-bill-on-desk.webp" alt="" width={780} height={1040} sizes="320px" />
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M20.3 16.8 83.9 14.5 89.4 74.9 16.8 77.200Z" /></svg>
      </span>
      <span className="site-shutter" />
      <span className="site-home" />
    </Handset>
  );
}

export function Laptop({ name, lang, alt }: { name: string; lang: Lang; alt: string }) {
  return (
    <span className="site-laptop">
      <span className="site-laptop-lid">
        <Image src={`/site/img/shot-${name}-${lang}-light.webp`} alt={alt} width={1920} height={1200} sizes="(min-width: 1000px) 960px, 92vw" />
      </span>
      <span className="site-laptop-base" />
    </span>
  );
}
