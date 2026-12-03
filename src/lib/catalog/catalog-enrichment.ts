import { CatalogPriceType, CatalogVariant, UnifiedCatalogItem } from './types';

interface RangeRule {
  match: RegExp;
  price_max: number | null;
  price_type: CatalogPriceType;
  variants: CatalogVariant[];
}

/**
 * Reglas de rangos y variantes alineadas con el catálogo público de Elena La Costurera.
 * Si el registro en Supabase ya trae `price_max` o `variants` propios, esos prevalecen siempre.
 */
const RANGE_RULES: RangeRule[] = [
  // Chaquetas & Blazers
  {
    match: /acortar mangas.*tajal[ií].*ojales/i,
    price_max: 38000,
    price_type: 'range',
    variants: [
      { label: 'Estándar desde hombro (tajalí)', price: 28000, extra_minutes: 0 },
      { label: 'Con ojales funcionales / desarme completo', price: 35000, extra_minutes: 30 },
      { label: 'Estructura sastre compleja / tela delicada', price: 38000, extra_minutes: 45 },
    ],
  },
  {
    match: /acortar mangas.*tajal[ií]/i,
    price_max: 45000,
    price_type: 'range',
    variants: [
      { label: 'Chaqueta sport / semi-estructurada', price: 35000, extra_minutes: 0 },
      { label: 'Saco estructura sastre completa', price: 45000, extra_minutes: 30 },
    ],
  },
  {
    match: /alargar mangas.*forro|adelgazar manga|ensanchar manga/i,
    price_max: 22000,
    price_type: 'range',
    variants: [
      { label: 'Sin forro (estándar)', price: 14000, extra_minutes: 0 },
      { label: 'Con forro interno', price: 18000, extra_minutes: 20 },
      { label: 'Con apertura de puño / botones', price: 22000, extra_minutes: 30 },
    ],
  },
  {
    match: /reducir ancho de hombros|ajuste hombros/i,
    price_max: 50000,
    price_type: 'range',
    variants: [
      { label: 'Chaqueta sport / sin armadura', price: 28000, extra_minutes: 0 },
      { label: 'Blazer con forro', price: 35000, extra_minutes: 30 },
      { label: 'Estructura sastre o cuero', price: 48000, extra_minutes: 60 },
    ],
  },
  {
    match: /entalle lateral|entalle.*chaqueta|entalle.*blazer|entalle.*saco/i,
    price_max: 35000,
    price_type: 'range',
    variants: [
      { label: 'Chaqueta sport (sin forro)', price: 16000, extra_minutes: 0 },
      { label: 'Blazer con forro', price: 24000, extra_minutes: 20 },
      { label: 'Saco de traje con estructura', price: 32000, extra_minutes: 40 },
    ],
  },
  {
    match: /cambio de forro.*(chaqueta|blazer|saco|abrigo)/i,
    price_max: 85000,
    price_type: 'range',
    variants: [
      { label: 'Blazer / chaqueta corta', price: 45000, extra_minutes: 0 },
      { label: 'Abrigo largo de paño', price: 65000, extra_minutes: 60 },
      { label: 'Abrigo pesado / cuero', price: 85000, extra_minutes: 90 },
    ],
  },
  // Pantalones & Jeans
  {
    match: /achicar cintura|achique de cintura|ajuste pretina/i,
    price_max: 25000,
    price_type: 'range',
    variants: [
      { label: 'Ajuste estándar (hasta 4 cm)', price: 14000, extra_minutes: 0 },
      { label: 'Ajuste medio (5 a 8 cm)', price: 20000, extra_minutes: 20 },
      { label: 'Reconstrucción integral (+8 cm o denim)', price: 25000, extra_minutes: 40 },
    ],
  },
  {
    match: /entalle de piernas|tapering|entubar/i,
    price_max: 22000,
    price_type: 'range',
    variants: [
      { label: 'Desde rodilla hacia abajo', price: 12000, extra_minutes: 0 },
      { label: 'Pierna completa (tiro a basta)', price: 18000, extra_minutes: 20 },
      { label: 'Con forro o costura doble denim', price: 22000, extra_minutes: 30 },
    ],
  },
  {
    match: /cambio.*cierre.*parka|cortavientos/i,
    price_max: 35000,
    price_type: 'range',
    variants: [
      { label: 'Cierre estándar separable', price: 18000, extra_minutes: 0 },
      { label: 'Cierre reforzado / doble carro', price: 26000, extra_minutes: 20 },
      { label: 'Termosellado / parka técnica larga', price: 35000, extra_minutes: 40 },
    ],
  },
  {
    match: /cambio cierre chaqueta pluma/i,
    price_max: 32000,
    price_type: 'range',
    variants: [
      { label: 'Chaqueta corta (sellado)', price: 22000, extra_minutes: 0 },
      { label: 'Parka pluma larga / doble carro', price: 32000, extra_minutes: 30 },
    ],
  },
  {
    match: /cambio cierre abrigo/i,
    price_max: 40000,
    price_type: 'range',
    variants: [
      { label: 'Abrigo de lana / paño', price: 22000, extra_minutes: 0 },
      { label: 'Abrigo largo / cuero pesado', price: 35000, extra_minutes: 30 },
    ],
  },
  {
    match: /acortar mangas chaqueta.*cuero/i,
    price_max: 25000,
    price_type: 'range',
    variants: [
      { label: 'Sin cierre en puño', price: 16000, extra_minutes: 0 },
      { label: 'Con cierre o broches en puño', price: 25000, extra_minutes: 30 },
    ],
  },
  {
    match: /entalle de cuero/i,
    price_max: 40000,
    price_type: 'range',
    variants: [
      { label: 'Entalle lateral simple', price: 25000, extra_minutes: 0 },
      { label: 'Con ajuste de forro y sisa', price: 40000, extra_minutes: 45 },
    ],
  },
  // Vestidos
  {
    match: /basta.*vestido.*(cola|múltiples|capas|encaje)/i,
    price_max: 40000,
    price_type: 'range',
    variants: [
      { label: '2 capas (tela + forro)', price: 18000, extra_minutes: 0 },
      { label: 'Múltiples capas / tul o gasa', price: 28000, extra_minutes: 45 },
      { label: 'Con cola o aplicación de encaje a mano', price: 40000, extra_minutes: 90 },
    ],
  },
  {
    match: /ajuste de tirantes/i,
    price_max: 36000,
    price_type: 'range',
    variants: [
      { label: 'Pabilos o tirantes simples', price: 8000, extra_minutes: 0 },
      { label: 'Tirantes con forro o ajuste medio', price: 16000, extra_minutes: 15 },
      { label: 'Tirantes con encaje, pedrería o estructura', price: 36000, extra_minutes: 45 },
    ],
  },
  {
    match: /entalle.*vestido|ajuste.*vestido/i,
    price_max: 35000,
    price_type: 'range',
    variants: [
      { label: 'Costados / pinzas simples', price: 12000, extra_minutes: 0 },
      { label: 'Con forro y cierre invisible', price: 22000, extra_minutes: 30 },
      { label: 'Corsé estructurado / pedrería', price: 35000, extra_minutes: 60 },
    ],
  },
  {
    match: /recogido de cola|bustle/i,
    price_max: 36000,
    price_type: 'range',
    variants: [
      { label: 'Bustle simple (1 punto / botón oculto)', price: 8000, extra_minutes: 0 },
      { label: 'Bustle multipunto (3 a 5 puntos)', price: 22000, extra_minutes: 30 },
      { label: 'Cola amplia / múltiples capas o tul', price: 36000, extra_minutes: 60 },
    ],
  },
];

export function enrichCatalogItem(raw: any): UnifiedCatalogItem {
  const basePrice = Number(raw.price || 0);
  const category = String(raw.category || 'General').trim();
  const dbVariants: CatalogVariant[] = Array.isArray(raw.variants) ? raw.variants : [];
  const dbPriceMax = raw.price_max != null ? Number(raw.price_max) : null;
  const dbPriceType: CatalogPriceType | undefined = raw.price_type;

  // Si la BD ya tiene variantes o rango definido, respetarlo siempre
  if (dbVariants.length > 0 || (dbPriceType && dbPriceType !== 'fixed') || (dbPriceMax && dbPriceMax > basePrice)) {
    return {
      ...raw,
      category,
      price: basePrice,
      price_max: dbPriceMax,
      price_type: dbPriceType || (dbPriceMax && dbPriceMax > basePrice ? 'range' : 'fixed'),
      variants: dbVariants,
    };
  }

  // Enriquecer con reglas unificadas si coincide por nombre
  const rule = RANGE_RULES.find((r) => r.match.test(String(raw.name || '')));
  if (rule) {
    // Asegurar que la primera variante nunca quede por debajo del precio base si fue editado
    const normalizedVariants = rule.variants.map((v, idx) =>
      idx === 0 && basePrice > 0 ? { ...v, price: Math.min(v.price, basePrice) === v.price ? v.price : basePrice } : v
    );
    return {
      ...raw,
      category,
      price: basePrice,
      price_max: rule.price_max && rule.price_max > basePrice ? rule.price_max : rule.price_max,
      price_type: rule.price_type,
      variants: normalizedVariants,
    };
  }

  return {
    ...raw,
    category,
    price: basePrice,
    price_max: null,
    price_type: 'fixed',
    variants: [],
  };
}

export function formatCatalogPrice(item: Pick<UnifiedCatalogItem, 'price' | 'price_max' | 'price_type'>): string {
  const min = Number(item.price || 0);
  const max = item.price_max ? Number(item.price_max) : null;

  if (item.price_type === 'range' && max && max > min) {
    return `$${min.toLocaleString('es-CL')} – $${max.toLocaleString('es-CL')}`;
  }
  if (item.price_type === 'from') {
    return `Desde $${min.toLocaleString('es-CL')}`;
  }
  return `$${min.toLocaleString('es-CL')}`;
}
