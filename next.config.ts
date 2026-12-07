import type { NextConfig } from "next";
const nextConfig: NextConfig = {
  serverExternalPackages: [],
  experimental: { serverActions: { bodySizeLimit: "1mb" } },
};
export default nextConfig;
