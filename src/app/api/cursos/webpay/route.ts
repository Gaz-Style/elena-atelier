import { NextResponse } from 'next/server';
import { createWebpayTransaction } from '@/lib/transbank';

const AVAILABLE_COURSES: Record<string, { name: string; price: number }> = {
    iniciacion: { name: 'Iniciación a la Costura', price: 52500 },
    confeccion: { name: 'Costura & Confección', price: 75000 },
    asesoria: { name: 'Asesoría Personalizada (1 hora)', price: 55000 },
};

export async function POST(request: Request) {
    try {
        const body = await request.json();
        const { leadId, courseId } = body;

        if (!leadId || typeof leadId !== 'string') {
            return NextResponse.json({ success: false, error: 'Falta el identificador de inscripción.' }, { status: 400 });
        }

        const course = AVAILABLE_COURSES[courseId];
        if (!course) {
            return NextResponse.json(
                { success: false, error: 'Este curso aún no está habilitado para pago online.' },
                { status: 400 }
            );
        }

        const origin = new URL(request.url).origin;
        const cleanLead = leadId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 12);
        const suffix = Date.now().toString(36).slice(-4);
        const buyOrder = `CUR_${cleanLead}_${suffix}`; // max 21 chars (Transbank limit: 26)
        const sessionId = `curso_${cleanLead}`;
        const returnUrl = `${origin}/api/webpay/callback?source=cursos&lead_id=${encodeURIComponent(leadId)}`;

        const res = await createWebpayTransaction(buyOrder, sessionId, course.price, returnUrl);
        if (!res.success || !res.url || !res.token) {
            return NextResponse.json(
                { success: false, error: res.error || 'No se pudo iniciar la transacción con Webpay.' },
                { status: 500 }
            );
        }

        return NextResponse.json({
            success: true,
            url: res.url,
            token: res.token,
            amount: course.price,
            courseName: course.name,
        });
    } catch (err: any) {
        console.error('[Cursos Webpay] Error iniciando pago:', err);
        return NextResponse.json(
            { success: false, error: err?.message || 'Error interno al iniciar el pago.' },
            { status: 500 }
        );
    }
}
