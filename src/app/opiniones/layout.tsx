import { Metadata } from 'next';

export const metadata: Metadata = {
    title: 'Opiniones y Experiencias de Clientas | Elena Atelier',
    description: 'Lee opiniones reales de nuestras clientas sobre arreglos de ropa, sastrería fina y vestidos de novia en Vitacura, y comparte tu experiencia.',
    openGraph: {
        title: 'Opiniones y Experiencias de Clientas | Elena Atelier',
        description: 'Testimonios reales sobre nuestro atelier de alta costura y sastrería en Vitacura.',
        images: [{ url: '/hero_seamstress_taller.png', width: 1200, height: 630, alt: 'Opiniones de Clientas Elena Atelier Vitacura' }],
    },
    twitter: {
        card: 'summary_large_image',
        images: ['/hero_seamstress_taller.png'],
    },
    alternates: {
        canonical: 'https://www.elenalacosturera.cl/opiniones',
    },
};

export default function OpinionesLayout({ children }: { children: React.ReactNode }) {
    return <>{children}</>;
}
