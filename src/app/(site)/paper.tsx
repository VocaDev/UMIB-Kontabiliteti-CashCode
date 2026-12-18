import Image from "next/image";

// The documents of the sample companies: made up, and drawn to look like the paper an accountant gets.
const PAPERS = {
  bill: { width: 1200, height: 1387 },
  invoice: { width: 1100, height: 1459 },
  receipt: { width: 560, height: 919 },
  statement: { width: 1200, height: 1015 },
} as const;

export function Paper({ name, alt, sizes, eager }: { name: keyof typeof PAPERS; alt: string; sizes: string; eager?: boolean }) {
  return (
    <Image className={`site-paper site-paper-${name}`} src={`/site/img/paper-${name}.webp`} {...PAPERS[name]} alt={alt}
      sizes={sizes} loading={eager ? "eager" : "lazy"} />
  );
}
