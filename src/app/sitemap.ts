import type { MetadataRoute } from "next";
import { SLUGS } from "./(site)/ndihme/articles";

export default function sitemap(): MetadataRoute.Sitemap {
  // The maintenance and error pages are deliberately noindex.
  return ["/", "/per-kontabiliste", "/per-biznese", "/cmimet", "/privatesia", "/kushtet", "/ndihme",
    ...SLUGS.map((slug) => `/ndihme/${slug}`)]
    .map((path) => ({ url: new URL(path, "https://kontix.onrender.com").href }));
}
