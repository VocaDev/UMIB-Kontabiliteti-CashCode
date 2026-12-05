import type { NextConfig } from "next";
import { securityHeaders } from "./src/lib/security-headers";

// Tailwind runs through PostCSS (postcss.config.mjs), so *.module.css files stay CSS modules.
const nextConfig: NextConfig = {
  // Do not tell the world which framework runs the app (#250).
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders() }];
  },
};

export default nextConfig;
