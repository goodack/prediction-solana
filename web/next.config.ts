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
  // Basic hardening: no framing (clickjacking of the burner wallet), no MIME sniffing, no
  // referrer leaks. (A full CSP would need nonces for Next's inline scripts: not worth the risk now.)
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
