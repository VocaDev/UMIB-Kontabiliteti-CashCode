import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  // The maintenance and error pages are deliberately noindex.
  return ["/", "/per-kontabiliste", "/per-biznese", "/cmimet", "/kontakt", "/privatesia", "/kushtet"]
    .map((path) => ({ url: new URL(path, "https://kontix.onrender.com").href }));
}
