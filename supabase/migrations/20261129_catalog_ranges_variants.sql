-- Unificación del Catálogo Maestro (Web + Bot WhatsApp + POS)
-- Agrega soporte para rangos de precio (Desde - Hasta), variantes táctiles y subcategorías

ALTER TABLE public.catalog
  ADD COLUMN IF NOT EXISTS price_max INTEGER DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS price_type TEXT NOT NULL DEFAULT 'fixed' CHECK (price_type IN ('fixed', 'range', 'from')),
  ADD COLUMN IF NOT EXISTS variants JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS subcategory TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS is_featured BOOLEAN NOT NULL DEFAULT false;

COMMENT ON COLUMN public.catalog.price IS 'Precio base o mínimo en CLP';
COMMENT ON COLUMN public.catalog.price_max IS 'Precio máximo referencial cuando price_type = range';
COMMENT ON COLUMN public.catalog.price_type IS 'fixed = precio único, range = desde-hasta, from = desde $X';
COMMENT ON COLUMN public.catalog.variants IS 'Lista de variantes/modificadores [{ label, price, extra_minutes?, note? }]';
