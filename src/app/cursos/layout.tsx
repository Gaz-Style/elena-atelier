import { Metadata } from 'next';

export const metadata: Metadata = {
    title: 'Cursos de Costura en Vitacura | Elena Atelier',
    description: 'Aprende costura y confección desde cero en Vitacura. Clases presenciales en grupos reducidos con materiales incluidos.',
    openGraph: {
        title: 'Cursos de Costura en Vitacura | Elena Atelier',
        description: 'Aprende costura y confección en grupos reducidos en nuestro atelier de Vitacura.',
        images: [{ url: '/curso-confeccion.png', width: 1200, height: 630, alt: 'Cursos de Costura Elena Atelier Vitacura' }],
    },
    twitter: {
        card: 'summary_large_image',
        images: ['/curso-confeccion.png'],
    },
};

export default function CursosLayout({ children }: { children: React.ReactNode }) {
    return <>{children}</>;
}
