import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { buildNewYearGiftCardCode } from '@/lib/promos';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const fullName = String(body.full_name || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const phone = String(body.phone || '').trim();
    const birthday = String(body.birthday || '').trim(); // YYYY-MM-DD

    if (!fullName || !email || !email.includes('@') || !birthday) {
      return NextResponse.json(
        { success: false, error: 'Por favor completa tu nombre, correo y fecha de nacimiento.' },
        { status: 400 }
      );
    }

    const code = buildNewYearGiftCardCode(fullName);

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    // Buscar si el cliente ya existe por correo
    const { data: existing } = await supabase
      .from('customers')
      .select('id, full_name, phone, utm_term')
      .ilike('email', email)
      .limit(1)
      .maybeSingle();

    if (existing?.id) {
      const alreadyRedeemed = Boolean(existing.utm_term && /CANJEAD/i.test(existing.utm_term));
      const updatePayload: Record<string, any> = {
        birthday,
        marketing_opt_in: true,
        utm_campaign: 'regalo_ano_nuevo_2027',
        utm_term: alreadyRedeemed ? existing.utm_term : code,
      };
      if (fullName) updatePayload.full_name = fullName;
      if (phone) updatePayload.phone = phone;

      const { error: updErr } = await supabase
        .from('customers')
        .update(updatePayload)
        .eq('id', existing.id);

      if (updErr) {
        console.error('[regalo-2027] update error:', updErr);
        return NextResponse.json({ success: false, error: 'No pudimos guardar tus datos.' }, { status: 500 });
      }
    } else {
      const { error: insErr } = await supabase.from('customers').insert([
        {
          full_name: fullName,
          email,
          phone: phone || null,
          birthday,
          marketing_opt_in: true,
          utm_source: 'email',
          utm_medium: 'campaign',
          utm_campaign: 'regalo_ano_nuevo_2027',
          utm_term: code,
        },
      ]);

      if (insErr) {
        console.error('[regalo-2027] insert error:', insErr);
        return NextResponse.json({ success: false, error: 'No pudimos registrar tu beneficio.' }, { status: 500 });
      }
    }

    return NextResponse.json({
      success: true,
      code,
      firstName: fullName.split(/\s+/)[0],
    });
  } catch (err) {
    console.error('[regalo-2027] unexpected error:', err);
    return NextResponse.json({ success: false, error: 'Error inesperado. Intenta nuevamente.' }, { status: 500 });
  }
}
