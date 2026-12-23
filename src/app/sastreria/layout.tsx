import { Metadata } from 'next';

export const metadata: Metadata = {
    title: 'Sastrería a Medida y Entalle en Vitacura | Elena Atelier',
    description: 'Sastrería fina para hombre y mujer en Vitacura. Entalle de trajes, chaquetas y confección a medida con retiro a domicilio.',
    openGraph: {
        title: 'Sastrería a Medida y Entalle en Vitacura | Elena Atelier',
        description: 'Sastrería tradicional de alta gama para hombre y mujer en Santiago.',
        images: [{ url: '/hero_seamstress_taller.png', width: 1200, height: 630, alt: 'Sastrería a Medida Elena Atelier Vitacura' }],
    },
    twitter: {
        card: 'summary_large_image',
        images: ['/hero_seamstress_taller.png'],
    },
};

export default function SastreriaLayout({ children }: { children: React.ReactNode }) {
    return <>{children}</>;
}
