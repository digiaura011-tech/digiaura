import type { NextConfig } from "next";
import { securityHeaders } from "./lib/headers";

const nextConfig: NextConfig = {
  output: "standalone",
  images: {
    unoptimized: true,
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders(),
      },
    ];
  },
  async redirects() {
    // 301 legacy-route redirects (specs.md §3, AC-18). Use statusCode so Next
    // emits HTTP 301 (permanent: true emits 308).
    return [
      { source: "/workflow", destination: "/digital-assets", statusCode: 301 },
      { source: "/ebook", destination: "/ebooks", statusCode: 301 },
      {
        source: "/course",
        destination: "/digital-assets?subcategory=courses",
        statusCode: 301,
      },
      { source: "/offer", destination: "/", statusCode: 301 },
    ];
  },
};

export default nextConfig;
