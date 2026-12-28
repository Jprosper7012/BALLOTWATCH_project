import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Allow the Arena live-preview origin to use Next.js development resources.
  allowedDevOrigins: ["**.e2b.app"],
};

export default nextConfig;
