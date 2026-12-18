import type { Metadata, Viewport } from "next";
import { Figtree, Lilita_One } from "next/font/google";
import { Suspense } from "react";
import { Splash } from "@/components/splash";
import "./globals.css";

const lilita = Lilita_One({ variable: "--font-lilita", weight: "400", subsets: ["latin"] });
const figtree = Figtree({ variable: "--font-figtree", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Braets", template: "%s · Braets" },
  description: "Eventos, mapa dos boxes e a Família Braets, num lugar só.",
  applicationName: "Braets",
  appleWebApp: { capable: true, title: "Braets", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  themeColor: "#140C2B",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className={`${lilita.variable} ${figtree.variable} h-full antialiased`}>
      <body className="min-h-full bg-noite text-texto">
        {/* Com Cache Components, tudo que depende do usuário fica dentro de um Suspense. */}
        <Suspense fallback={<Splash />}>{children}</Suspense>
      </body>
    </html>
  );
}
