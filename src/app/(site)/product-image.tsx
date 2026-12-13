import Image from "next/image";
import type { Screenshot } from "./data";

export function ProductImage({ name, alt, sizes, fetchPriority }: {
  name: Screenshot;
  alt: string;
  sizes: string;
  fetchPriority?: "high";
}) {
  const phone = name.startsWith("phone-");
  const entry = name === "desk-entry-invoice";
  const summary = name === "desk-crop-summary";

  return (
    <Image
      src={`/site/img/${name}.webp`}
      alt={alt}
      width={phone ? 780 : entry || summary ? 1600 : 1920}
      height={phone ? 1688 : entry ? 442 : summary ? 884 : 1200}
      sizes={sizes}
      loading={fetchPriority ? "eager" : undefined}
      fetchPriority={fetchPriority}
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
