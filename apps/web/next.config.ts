import type { NextConfig } from "next";

const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://*.supabase.co",
  "media-src 'self' blob:",
  "font-src 'self' data:",
  "connect-src 'self' https://*.supabase.co",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const config: NextConfig = {
  // Workspace packages ship TypeScript source.
  transpilePackages: ["@raftaar/domain", "@raftaar/tokens", "@raftaar/schemas"],
  poweredByHeader: false,
  // packages/domain uses NodeNext-style ".js" import paths for its .ts files.
  // Phone photos for KYC and rider documents can be a few MB (files are checked again server-side).
  experimental: {
    extensionAlias: { ".js": [".ts", ".tsx", ".js"] },
    serverActions: { bodySizeLimit: "6mb" },
  },
  // /coverage became /cities (23 Dec 2026); old links and search results keep working.
  async redirects() {
    return [{ source: "/coverage", destination: "/cities", permanent: true }];
  },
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
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          // ASVS 14.4.3 (T-152). 'unsafe-inline' scripts stay until nonces are added: React
          // escapes all output and no user HTML is rendered. Everything else is locked down.
          { key: "Content-Security-Policy", value: CSP },
        ],
      },
    ];
  },
};

export default config;
