import { getImageProps } from "next/image";
import type { Lang } from "@/components/shell/messages";
import type { Shot } from "./data";

const DESK = { width: 1640, height: 1360 };
const PHONE = { width: 780, height: 1400 };

/** A page of the app in the visitor's language. On a phone it is the app's own phone screen. */
export function AppShot({ name, lang, alt }: { name: Shot; lang: Lang; alt: string }) {
  const src = `/site/img/shot-${name}-${lang}-light`;
  const { props: phone } = getImageProps({ src: `${src}-phone.webp`, alt, ...PHONE, sizes: "92vw" });
  const { props: desk } = getImageProps({ src: `${src}.webp`, alt, ...DESK, sizes: "(min-width: 1000px) 820px, 92vw" });
  return (
    <picture className="site-shot">
      <source media="(max-width: 700px)" srcSet={phone.srcSet} sizes={phone.sizes} {...PHONE} />
      <img {...desk} alt={alt} />
    </picture>
  );
}
