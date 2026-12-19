import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Cotización Privada | ELENA La Costurera',
  robots: {
    index: false,
    follow: false,
  },
};

export default function PresupuestoLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
