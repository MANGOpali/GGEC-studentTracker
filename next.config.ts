import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Optional separate build folder, e.g. to verify a build while `next dev` is running
  distDir: process.env.NEXT_DIST_DIR || ".next",
  experimental: {
    serverActions: {
      allowedOrigins: ["localhost:3000"],
    },
  },
};

export default nextConfig;
