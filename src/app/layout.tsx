import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { connection } from "next/server";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export const metadata: Metadata = {
  title: "Lotus — Cobros recurrentes que explican tu neto",
  description:
    "Lotus ayuda a negocios colombianos a cobrar de forma recurrente y a entender, en pesos colombianos, cuánto recibieron, cuánto enviaron y qué explica su neto. Beta con datos de prueba: ningún cobro es real.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#ECE9F7",
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // La CSP usa un nonce por petición (B-27 a): una página prerenderizada no lo llevaría y sus scripts quedarían
  // bloqueados. Por eso todas las rutas se renderizan por petición.
  await connection();
  return (
    <html lang="es-CO" className={`${inter.variable} h-full`}>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
