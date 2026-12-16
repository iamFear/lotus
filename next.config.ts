import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* Lotus: desactivamos cacheComponents para dashboard con fechas en cliente */
  cacheComponents: false,
  partialPrefetching: false,
  // Cabeceras de seguridad básicas, iguales para toda petición. La CSP (B-27 a) no va aquí: lleva un nonce por
  // petición, así que la arma src/proxy.ts con src/lib/security/csp.ts (orígenes permitidos y modo LOTUS_CSP).
  // (X-Frame-Options: DENY no afecta a Mercado Pago ni a hCaptcha: protege a Lotus de ser enmarcado.)
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
        ],
      },
    ];
  },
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
