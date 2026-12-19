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
      {
        // Download links hand out short-lived capability URLs (60 s signed
        // URLs) — they must never leak through a Referer header (plan.md M5,
        // FR-9). Must follow the global entry: same-key config headers are
        // last-wins, and route-handler headers are appended after them.
        source: "/api/download/:orderId",
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
      },
      {
        // FR-6.1: admin responses are never indexable — page-level noindex
        // metadata plus this header for non-HTML responses.
        source: "/admin/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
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
