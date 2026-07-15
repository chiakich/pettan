import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Minimal server bundle for the 256MB fly.io machine.
  output: "standalone",
};

export default nextConfig;
