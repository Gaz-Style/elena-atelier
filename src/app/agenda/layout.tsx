import { Metadata } from 'next';

export const metadata: Metadata = {
    title: 'Agendar Cita en Taller Vitacura | Elena Atelier',
    description: 'Reserva tu visita presencial en Av. Tabancura 1091, Vitacura. Evaluamos tu prenda para arreglos, novias, sastrería o alta costura.',
    openGraph: {
        title: 'Agendar Cita en Taller Vitacura | Elena Atelier',
        description: 'Reserva tu visita presencial en nuestro Atelier de Vitacura.',
        images: [{ url: '/hero_seamstress_taller.png', width: 1200, height: 630, alt: 'Agendar Cita en Elena Atelier Vitacura' }],
    },
    twitter: {
        card: 'summary_large_image',
        images: ['/hero_seamstress_taller.png'],
    },
};

export default function AgendaLayout({ children }: { children: React.ReactNode }) {
    return <>{children}</>;
}
