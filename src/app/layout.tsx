import type { Metadata } from "next";
import { Outfit, Plus_Jakarta_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const outfit = Outfit({
  subsets: ["latin"],
  variable: "--font-display",
  weight: ["500", "600", "700", "800"],
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
  weight: ["400", "500", "600", "700"],
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "Rappi Telemetry · AI Store Availability Observatory",
  description:
    "Dashboard analítico e inteligencia conversacional con tool calling para monitoreo histórico del valor de la métrica de tiendas visibles (synthetic_monitoring_visible_stores) en Rappi.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="es"
      className={`${outfit.variable} ${jakarta.variable} ${jetbrainsMono.variable} dark`}
    >
      <body className="font-sans telemetry-bg min-h-screen text-slate-100 selection:bg-[#FF441F]/30 selection:text-white">
        {children}
      </body>
    </html>
  );
}
