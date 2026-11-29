import { NextResponse } from 'next/server';

interface CatalogInputItem {
  id: string;
  name: string;
  category: string;
}

export async function POST(req: Request) {
  try {
    const { garmentName, catalogItems } = (await req.json()) as {
      garmentName?: string;
      catalogItems?: CatalogInputItem[];
    };

    const cleanGarment = String(garmentName || '').trim();
    if (!cleanGarment || !Array.isArray(catalogItems) || catalogItems.length === 0) {
      return NextResponse.json({ matchedIds: [], label: null });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ matchedIds: [], label: null });
    }

    const compactList = catalogItems
      .map((item) => `${item.id}|${item.category}|${item.name}`)
      .join('\n');

    const prompt = `Eres una modista experta de un taller de alta costura y arreglos.
El cliente trajo esta prenda: "${cleanGarment}".

A continuación tienes el catálogo de arreglos disponibles (formato: id|categoría|nombre):
${compactList}

Devuelve un JSON estricto con:
1. "label": nombre corto del tipo de prenda detectada (ej: "Pantalón", "Enterito", "Cortina", "Chaqueta").
2. "matchedIds": arreglo de strings con los IDs de los servicios que SÍ aplican lógicamente a "${cleanGarment}".
Reglas estrictas:
- Excluye cualquier servicio que sea claramente para otra prenda distinta (ej: si es pantalón o enterito, NO incluyas bastas de abrigo, chaqueta, cortina o vestido de novia; si es cortina, solo servicios de cortinas/hogar).
- Incluye tanto arreglos específicos de esa prenda como arreglos compatibles (ej: bastas aplicables, cierres, entalles, parches).

Responde SOLO JSON válido: {"label": "...", "matchedIds": ["..."]}`;

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: 'application/json',
          },
        }),
      }
    );

    if (!res.ok) {
      return NextResponse.json({ matchedIds: [], label: null });
    }

    const data = await res.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
    const parsed = JSON.parse(rawText);

    const validIdSet = new Set(catalogItems.map((i) => i.id));
    const matchedIds: string[] = Array.isArray(parsed.matchedIds)
      ? parsed.matchedIds.filter((id: any) => typeof id === 'string' && validIdSet.has(id))
      : [];

    return NextResponse.json({
      label: typeof parsed.label === 'string' ? parsed.label : null,
      matchedIds,
    });
  } catch (err) {
    console.error('Error in /api/pos/suggest-services:', err);
    return NextResponse.json({ matchedIds: [], label: null });
  }
}
