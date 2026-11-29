export interface CatalogVariant {
  label: string;
  price: number;
  extra_minutes?: number;
  note?: string;
}

export type CatalogPriceType = 'fixed' | 'range' | 'from';

export interface UnifiedCatalogItem {
  id: string;
  name: string;
  description?: string | null;
  price: number;
  price_max?: number | null;
  price_type?: CatalogPriceType;
  variants?: CatalogVariant[];
  category: string;
  subcategory?: string | null;
  active: boolean;
  production_time_minutes?: number;
  material_cost?: number;
  suggested_price?: number;
  is_featured?: boolean;
}
