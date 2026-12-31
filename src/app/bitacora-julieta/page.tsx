import type { Metadata } from 'next';
import BitacoraClient from './BitacoraClient';

export const metadata: Metadata = {
  title: 'Bitácora de Atelier · Julieta',
  description: 'Cuaderno privado de reflexión creativa y liderazgo.',
  robots: {
    index: false,
    follow: false,
    googleBot: {
      index: false,
      follow: false,
    },
  },
};

export default function BitacoraJulietaPage() {
  return <BitacoraClient />;
}
