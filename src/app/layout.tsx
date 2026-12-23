import type { Metadata, Viewport } from "next";
import { Playfair_Display, Inter, Geist } from "next/font/google";
import LayoutWrapper from "@/components/LayoutWrapper";
import WhatsAppButton from "@/components/WhatsAppButton";
import PublicTrackers from "@/components/PublicTrackers";
import { ElenaAtelierSchema } from "@/lib/seo";
import "./globals.css";
import { cn } from "@/lib/utils";

const geist = Geist({subsets:['latin'],variable:'--font-sans'});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const playfair = Playfair_Display({
  variable: "--font-heading",
  subsets: ["latin"],
});

export const viewport: Viewport = {
  themeColor: '#282f32',
  width: 'device-width',
  initialScale: 1,
};

export const metadata: Metadata = {
  metadataBase: new URL("https://www.elenalacosturera.cl"),
  alternates: {
    canonical: './',
  },
  title: "ELENA Atelier | Alta Costura y Arreglos en Vitacura",
  description: "Atelier de alta costura y arreglos de ropa fina en Av. Tabancura 1091, Vitacura. Novias, gala, sastrería a medida y retiro a domicilio en Sector Oriente.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Elena OS",
  },
  keywords: [
    "alta costura vitacura",
    "costurera lo barnechea",
    "arreglos de ropa las condes",
    "atelier vestidos de novia santiago",
    "vestidos de gala a medida",
    "vestidos de graduacion vitacura",
    "sastreria fina santiago",
    "compostura de ropa la dehesa",
    "upcycling nupcial chile",
    "elena la costurera tabancura"
  ],
  authors: [{ name: "Equipo de Elena La Costurera" }],
  openGraph: {
    title: "ELENA La Costurera | Atelier de Alta Costura en Vitacura, Santiago",
    description: "Atelier de Alta Costura y arreglos de ropa fina en Av. Tabancura 1091, Vitacura. Especialistas en vestidos de novia, gala, graduación y sastrería a medida.",
    url: "https://www.elenalacosturera.cl",
    siteName: "ELENA La Costurera",
    images: [
      {
        url: "/trabajos/model_desnuda_color.png",
        width: 1200,
        height: 630,
        alt: "ELENA La Costurera Atelier Vitacura",
      },
    ],
    locale: "es_CL",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "ELENA La Costurera | Atelier de Alta Costura en Vitacura",
    description: "Atelier de Alta Costura y arreglos de ropa fina en Av. Tabancura 1091, Vitacura, Santiago. Vestidos de novia, gala y sastrería.",
    images: ["/trabajos/model_desnuda_color.png"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" className={cn("font-sans", geist.variable)}>
      <body
        className={`${inter.variable} ${playfair.variable} antialiased font-sans text-white bg-brand-charcoal flex flex-col min-h-screen`}
      >
        <PublicTrackers />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(ElenaAtelierSchema) }}
        />
        <LayoutWrapper>
          {children}
        </LayoutWrapper>
        <WhatsAppButton />
      </body>
    </html>
  );
}
