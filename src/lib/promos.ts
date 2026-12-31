export interface NewYearGiftCardStatus {
  hasGiftCard: boolean;
  isActive: boolean;
  isRedeemed: boolean;
  code: string;
  redeemedAt: string | null;
  discountPercent: number;
}

export function buildNewYearGiftCardCode(fullName: string): string {
  const cleanFirst = String(fullName || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z]/g, '')
    .slice(0, 4)
    .toUpperCase() || 'VIP';
  return `ELENA20-${cleanFirst}`;
}

export function getNewYearGiftCardStatus(customer?: {
  full_name?: string | null;
  utm_campaign?: string | null;
  utm_term?: string | null;
} | null): NewYearGiftCardStatus {
  const empty: NewYearGiftCardStatus = {
    hasGiftCard: false,
    isActive: false,
    isRedeemed: false,
    code: '',
    redeemedAt: null,
    discountPercent: 20,
  };
  if (!customer) return empty;

  const utmCampaign = String(customer.utm_campaign || '').trim().toLowerCase();
  const utmTerm = String(customer.utm_term || '').trim();
  const isRegalo2027 =
    utmCampaign === 'regalo_ano_nuevo_2027' ||
    /^ELENA20-/i.test(utmTerm);

  if (!isRegalo2027) return empty;

  const [rawCode, redeemedPart] = utmTerm.split('|');
  const code = /^ELENA20-/i.test(rawCode || '')
    ? rawCode.toUpperCase()
    : buildNewYearGiftCardCode(customer.full_name || '');

  const isRedeemed = Boolean(redeemedPart && /CANJEAD/i.test(redeemedPart));
  const redeemedAt = isRedeemed ? redeemedPart.replace(/^CANJEAD[OA]:?/i, '').trim() || null : null;

  return {
    hasGiftCard: true,
    isActive: !isRedeemed,
    isRedeemed,
    code,
    redeemedAt,
    discountPercent: 20,
  };
}

/**
 * La Gift Card Año Nuevo 2027 (20% OFF) aplica solo en arreglos/composturas
 * (no en Cursos ni proyectos de Alta Costura / Novias).
 */
export function isEligibleForNewYearRepairDiscount(item: { category?: string | null; name?: string | null }): boolean {
  const cat = String(item.category || '').toLowerCase();
  const name = String(item.name || '').toLowerCase();
  if (cat.includes('curso') || name.includes('curso') || name.includes('iniciación a la costura')) return false;
  if (cat.includes('alta costura') || cat.includes('novia') || cat.includes('confección')) return false;
  return true;
}

export function formatBirthdayShort(birthday?: string | null): string {
  if (!birthday) return '';
  const match = String(birthday).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return birthday;
  const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const monthIdx = Math.max(0, Math.min(11, parseInt(match[2], 10) - 1));
  return `${parseInt(match[3], 10)} ${months[monthIdx]}`;
}
