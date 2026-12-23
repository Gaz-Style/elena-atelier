import { Metadata } from 'next';

export const metadata: Metadata = {
    title: 'Vestidos de Novia a Medida en Vitacura | Elena Atelier',
    description: 'Diseño exclusivo de vestidos de novia, alta costura y upcycling nupcial en Vitacura. Agenda tu experiencia íntima de diseño.',
    openGraph: {
        title: 'Vestidos de Novia a Medida en Vitacura | Elena Atelier',
        description: 'Diseño exclusivo de vestidos de novia, alta costura y upcycling nupcial en Vitacura.',
        images: [{ url: '/trabajos/novias/iglesia/Sofi_novia_1.png', width: 1200, height: 630, alt: 'Vestidos de Novia Alta Costura Elena Atelier' }],
    },
    twitter: {
        card: 'summary_large_image',
        images: ['/trabajos/novias/iglesia/Sofi_novia_1.png'],
    },
};

export default function NoviasLayout({ children }: { children: React.ReactNode }) {
    return <>{children}</>;
}
