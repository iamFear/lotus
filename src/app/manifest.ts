import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Lotus",
    short_name: "Lotus",
    description:
      "Cobros recurrentes en COP y un dashboard que explica tu neto. Beta con datos de prueba.",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#ECE9F7",
    theme_color: "#ECE9F7",
    lang: "es-CO",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
