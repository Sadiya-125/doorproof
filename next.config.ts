import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Classic dynamic rendering: every operational page reads live database state.
  cacheComponents: false,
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
