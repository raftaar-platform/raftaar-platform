import type { NextConfig } from "next";

const config: NextConfig = {
  // Workspace packages ship TypeScript source.
  transpilePackages: ["@raftaar/domain", "@raftaar/tokens", "@raftaar/schemas"],
  poweredByHeader: false,
  // packages/domain uses NodeNext-style ".js" import paths for its .ts files.
  experimental: { extensionAlias: { ".js": [".ts", ".tsx", ".js"] } },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(self), geolocation=(self), microphone=()" },
          // HTTPS only for a year, subdomains included (launch checklist, T-099).
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
        ],
      },
    ];
  },
};

export default config;
