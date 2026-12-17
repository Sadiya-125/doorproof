import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Classic dynamic rendering: every operational page reads live database state.
  cacheComponents: false,
  poweredByHeader: false,
  // Other sites may not show DoorProof inside a frame and pass it off as theirs.
  async headers() {
    return [{ source: "/:path*", headers: [{ key: "Content-Security-Policy", value: "frame-ancestors 'self'" }, { key: "X-Frame-Options", value: "SAMEORIGIN" }] }];
  },
  async redirects() {
    return [
      { source: "/verification", destination: "/investigations", permanent: true },
      { source: "/predictive", destination: "/insights", permanent: true },
    ];
  },
  serverExternalPackages: ["@electric-sql/pglite"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
