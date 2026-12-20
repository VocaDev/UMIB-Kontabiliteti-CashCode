import Image from "next/image";
import type { Screenshot } from "./data";

export function ProductImage({ name, alt, sizes }: {
  name: Screenshot;
  alt: string;
  sizes: string;
}) {
  const phone = name.startsWith("phone-");
  const summary = name === "desk-crop-summary";

  return (
    <Image
      src={`/site/img/${name}.webp`}
      alt={alt}
      width={phone ? 780 : summary ? 1600 : 1920}
      height={phone ? 1688 : summary ? 884 : 1200}
      sizes={sizes}
    />
  );
}

export function ProductFrame(props: Parameters<typeof ProductImage>[0]) {
  return (
    <div className="site-browser">
      <ProductImage {...props} />
    </div>
  );
}
