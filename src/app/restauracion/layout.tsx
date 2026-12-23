import { Metadata } from 'next';

export const metadata: Metadata = {
    title: 'Restauración de Prendas Finas en Vitacura | Elena Atelier',
    description: 'Especialistas en restauración de prendas delicadas, vestidos de fiesta y ropa de lujo con terminaciones invisibles en Vitacura.',
    openGraph: {
        title: 'Restauración de Prendas Finas en Vitacura | Elena Atelier',
        description: 'Especialistas en restauración de prendas delicadas, vestidos de fiesta y ropa de lujo.',
        images: [{ url: '/hero_seamstress_taller.png', width: 1200, height: 630, alt: 'Restauración de Prendas Finas Elena Atelier' }],
    },
    twitter: {
        card: 'summary_large_image',
        images: ['/hero_seamstress_taller.png'],
    },
};

export default function RestauracionLayout({ children }: { children: React.ReactNode }) {
    return <>{children}</>;
}
