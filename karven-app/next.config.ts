import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Produces a minimal .next/standalone server (only the files each page actually
  // needs) so the Docker runtime image doesn't have to ship node_modules.
  output: "standalone",
};

export default nextConfig;
