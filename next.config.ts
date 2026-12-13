import type { NextConfig } from "next";

// Every page reads live data from Postgres, so pages are rendered per request
// (export const dynamic = "force-dynamic" in the root layout). No caching layer to reason about.
const nextConfig: NextConfig = {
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
