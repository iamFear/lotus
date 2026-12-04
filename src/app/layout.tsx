import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Lotus — Pagos para Colombia",
  description:
    "Lotus es la plataforma de pagos pensada para Colombia: PSE, Nequi, Bre-B, tarjetas y links de pago con analytics en tiempo real.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="es" className="h-full">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
