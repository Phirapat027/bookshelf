import type { NextConfig } from "next";

// Toy app: allow remote images from any host (covers may come from anywhere).
const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "**" },
      { protocol: "http", hostname: "**" },
    ],
  },
};

export default nextConfig;
