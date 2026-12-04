import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* Lotus: desactivamos cacheComponents para dashboard con fechas en cliente */
  cacheComponents: false,
  partialPrefetching: false,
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
