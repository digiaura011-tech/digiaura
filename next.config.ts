import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Same production shape as the real app (specs §1, plan M1).
  output: "standalone",
  images: { unoptimized: true },
};

export default nextConfig;
