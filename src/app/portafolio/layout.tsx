import { Metadata } from 'next';

export const metadata: Metadata = {
    title: 'Portafolio de Vestidos y Alta Costura | Elena Atelier',
    description: 'Explora nuestra galería real de vestidos de novia, gala, graduación, restauración y sastrería a medida creados en Vitacura.',
    openGraph: {
        title: 'Portafolio de Vestidos y Alta Costura | Elena Atelier',
        description: 'Galería de vestidos de novia, trajes de fiesta y sastrería a medida.',
        images: [{ url: '/trabajos/model_desnuda_color.png', width: 1200, height: 630, alt: 'Portafolio de Alta Costura Elena Atelier' }],
    },
    twitter: {
        card: 'summary_large_image',
        images: ['/trabajos/model_desnuda_color.png'],
    },
};

export default function PortafolioLayout({ children }: { children: React.ReactNode }) {
    return <>{children}</>;
}
