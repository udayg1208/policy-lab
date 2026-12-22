import type { NextConfig } from "next";

// Every page reads live rows from Postgres, so pages are rendered per request
// (see `dynamic = "force-dynamic"` in app/layout.tsx) instead of using Cache Components.
const nextConfig: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ["pg"],
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
};

export default nextConfig;
