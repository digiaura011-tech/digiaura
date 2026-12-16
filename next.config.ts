import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  images: {
    unoptimized: true,
  },
  async redirects() {
    // 301 legacy-route redirects (specs.md §3, AC-18)
    return [
      { source: "/workflow", destination: "/digital-assets", permanent: true },
      { source: "/ebook", destination: "/ebooks", permanent: true },
      {
        source: "/course",
        destination: "/digital-assets?subcategory=courses",
        permanent: true,
      },
      { source: "/offer", destination: "/", permanent: true },
    ];
  },
};

export default nextConfig;
