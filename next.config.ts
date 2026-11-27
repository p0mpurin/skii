import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  distDir: process.env.PISTE_NEXT_DIR || ".next",
};

export default nextConfig;
