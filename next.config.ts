import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* Lotus: desactivamos cacheComponents para dashboard con fechas en cliente */
  cacheComponents: false,
  partialPrefetching: false,
  // Cabeceras de seguridad básicas. (CSP estricta pendiente: requiere nonces con el runtime de Next.)
  // Cuando se agregue una CSP, el checkout con Mercado Pago (Card Payment Brick) necesita, de forma acotada:
  //   script-src  https://sdk.mercadopago.com  ·  connect-src  https://api.mercadopago.com https://*.mercadopago.com
  //   frame-src   https://*.mercadopago.com https://*.mercadolibre.com https://*.mercadolivre.com  ·  img-src  https://*.mercadopago.com https://http2.mlstatic.com
  // (X-Frame-Options: DENY no afecta: protege Lotus de ser enmarcado, no los iframes que Lotus incrusta.)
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
