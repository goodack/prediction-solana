import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  images: {
    remotePatterns: [{ protocol: "https", hostname: "a.espncdn.com" }],
  },
  serverExternalPackages: ["@pm-amm/sdk"],
  // The landing page used to live at /about; the app moved from / to /play
  async redirects() {
    return [{ source: "/about", destination: "/", permanent: false }];
  },
};

export default nextConfig;
