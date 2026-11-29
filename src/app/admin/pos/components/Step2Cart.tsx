'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { usePOS, CartItem } from './POSContext';
import { getCatalog } from '@/app/admin/catalog/actions';
import {
  ShoppingCart,
  Plus,
  Search,
  ArrowRight,
  ArrowLeft,
  X,
  Sparkles,
  ChevronRight,
  ChevronDown,
  Clock,
  Check,
  Scissors,
  Shirt,
  RotateCcw,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { HauteCoutureModal } from './HauteCoutureModal';
import { formatCatalogPrice } from '@/lib/catalog/catalog-enrichment';
import type { CatalogVariant, UnifiedCatalogItem } from '@/lib/catalog/types';

type WorkMode = 'compostura' | 'confeccion';

const GARMENT_PRESETS = [
  { label: 'Pantalón', catHint: 'Pantalones' },
  { label: 'Jeans', catHint: 'Jeans & Denim' },
  { label: 'Chaqueta / Blazer', catHint: 'Chaquetas & Blazers' },
  { label: 'Vestido', catHint: 'Vestidos & Gala' },
  { label: 'Camisa / Blusa', catHint: 'Camisas & Blusas' },
  { label: 'Abrigo / Parka', catHint: 'Abrigos & Cuero' },
  { label: 'Falda', catHint: 'Camisas & Blusas' },
  { label: 'Otro', catHint: '' },
];

const CONFECCION_CATEGORIES = new Set(['Confección', 'Gala/Novias', 'Novias', 'Gala']);

const getDefaultProductionHours = (name: string, category: string): number => {
  const n = name.toLowerCase();
  if (n.includes('basta máquina') || n.includes('basta maquina')) return 0.5;
  if (n.includes('basta postizo')) return 1.0;
  if (n.includes('basta a mano')) return 1.5;
  if (n.includes('basta sesgo')) return 1.5;
  if (n.includes('basta vestido con cola')) return 3.0;
  if (n.includes('basta vestido s/cola')) return 2.0;
  if (category.toLowerCase().includes('bastas')) return 1.0;
  return 1.0;
};

const formatMinutesShort = (mins?: number): string => {
  const m = Number(mins || 0);
  if (m <= 0) return '1h';
  if (m < 60) return `${m}m`;
  const h = m / 60;
  return Number.isInteger(h) ? `${h}h` : `${h.toFixed(1)}h`;
};

export default function Step2Cart() {
  const { cart, addToCart, removeFromCart, setCurrentStep, atelierConfig, bridalConfig, setBridalConfig } = usePOS();
  const [catalog, setCatalog] = useState<UnifiedCatalogItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Modo principal del paso: Compostura vs Diseño y Confección
  const [workMode, setWorkMode] = useState<WorkMode>('compostura');

  // Paso 1 dentro de Compostura: Prenda física
  const [garmentType, setGarmentType] = useState<string>('Pantalón');
  const [garmentLabel, setGarmentLabel] = useState<string>('');
  const [garmentDetail, setGarmentDetail] = useState<string>('');
  const [garmentError, setGarmentError] = useState<boolean>(false);

  // Filtro de catálogo en Compostura
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [expandedItemId, setExpandedItemId] = useState<string | null>(null);
  const [selectedVariantIdx, setSelectedVariantIdx] = useState<number>(0);
  const [customVariantPrice, setCustomVariantPrice] = useState<string>('');

  // Servicio por tiempo (fuera de catálogo en Compostura)
  const [showCustomTimeService, setShowCustomTimeService] = useState(false);
  const [customServiceName, setCustomServiceName] = useState('');
  const [customServiceHours, setCustomServiceHours] = useState('1.5');
  const [customServicePrice, setCustomServicePrice] = useState('');

  // Estado de Diseño y Confección
  const [selectedConfeccionId, setSelectedConfeccionId] = useState<string>('');
  const [confeccionGarment, setConfeccionGarment] = useState<string>('');
  const [confeccionPrice, setConfeccionPrice] = useState<string>('');
  const [confeccionHours, setConfeccionHours] = useState<string>('8');
  const [confeccionNotes, setConfeccionNotes] = useState<string>('');
  const [isHcModalOpen, setIsHcModalOpen] = useState(false);

  const hourlyRate = atelierConfig?.labor_hourly_rate || 25000;
  const marginPercentage = atelierConfig?.default_margin_percentage || 0;

  const calcSuggestedPrice = (hoursStr: string) => {
    const hours = Number(hoursStr) || 0;
    const baseCost = hours * hourlyRate;
    const raw = marginPercentage > 0 ? baseCost / (1 - marginPercentage / 100) : baseCost;
    return Math.round(raw / 500) * 500;
  };

  const suggestedComposturaPrice = useMemo(() => calcSuggestedPrice(customServiceHours), [customServiceHours, hourlyRate, marginPercentage]);
  const suggestedConfeccionPrice = useMemo(() => calcSuggestedPrice(confeccionHours), [confeccionHours, hourlyRate, marginPercentage]);

  useEffect(() => {
    getCatalog(true).then((res) => {
      setCatalog(res);
      setIsLoading(false);
    });
  }, []);

  const composturaCatalog = useMemo(
    () => catalog.filter((c) => !CONFECCION_CATEGORIES.has(c.category.trim())),
    [catalog]
  );

  const confeccionCatalog = useMemo(
    () => catalog.filter((c) => CONFECCION_CATEGORIES.has(c.category.trim())),
    [catalog]
  );

  const categories = useMemo(
    () => Array.from(new Set(composturaCatalog.map((c) => c.category.trim()))).sort(),
    [composturaCatalog]
  );

  const filteredCompostura = useMemo(() => {
    return composturaCatalog.filter((item) => {
      const matchesSearch =
        item.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (item.description || '').toLowerCase().includes(searchTerm.toLowerCase());
      const matchesCategory = selectedCategory ? item.category.trim() === selectedCategory : true;
      return matchesSearch && matchesCategory;
    });
  }, [composturaCatalog, searchTerm, selectedCategory]);

  // Nombre efectivo de la prenda en Compostura
  const resolveActiveGarmentName = (): string | null => {
    const typed = garmentLabel.trim();
    if (typed) return typed;
    if (garmentType && garmentType !== 'Otro') return garmentType;
    return null;
  };

  const handleSelectGarmentPreset = (preset: { label: string; catHint: string }) => {
    setGarmentType(preset.label);
    setGarmentError(false);
    if (preset.catHint && categories.includes(preset.catHint)) {
      setSelectedCategory(preset.catHint);
    } else if (preset.label === 'Otro') {
      setSelectedCategory('');
    }
  };

  const handlePriceChange = (val: string, setter: (v: string) => void) => {
    const digitsOnly = val.replace(/\D/g, '');
    if (!digitsOnly) {
      setter('');
      return;
    }
    setter(parseInt(digitsOnly, 10).toLocaleString('es-CL'));
  };

  const handleRowAction = (item: UnifiedCatalogItem) => {
    const garment = resolveActiveGarmentName();
    if (!garment) {
      setGarmentError(true);
      return;
    }

    const hasVariants = (item.variants && item.variants.length > 0) || (item.price_max && item.price_max > item.price);
    if (hasVariants) {
      if (expandedItemId === item.id) {
        setExpandedItemId(null);
      } else {
        setExpandedItemId(item.id);
        setSelectedVariantIdx(0);
        const initialPrice = item.variants && item.variants.length > 0 ? item.variants[0].price : item.price;
        setCustomVariantPrice(initialPrice.toLocaleString('es-CL'));
      }
      return;
    }

    const catalogMinutes = Number(item.production_time_minutes || 0);
    const calculatedHours = catalogMinutes > 0 ? catalogMinutes / 60 : getDefaultProductionHours(item.name, item.category);
    const noteParts = [garmentDetail.trim(), item.description || ''].filter(Boolean);

    addToCart({
      id: crypto.randomUUID(),
      name: `${garment} — ${item.name}`,
      price: item.price,
      category: item.category,
      isCustom: false,
      details: {
        garment,
        serviceName: item.name,
        hours: calculatedHours,
        notes: noteParts.join(' · '),
      },
    });
    setGarmentDetail('');
  };

  const handleSelectVariant = (variant: CatalogVariant, idx: number) => {
    setSelectedVariantIdx(idx);
    setCustomVariantPrice(variant.price.toLocaleString('es-CL'));
  };

  const handleAddVariantToCart = (item: UnifiedCatalogItem) => {
    const garment = resolveActiveGarmentName();
    if (!garment) {
      setGarmentError(true);
      return;
    }

    const variants = item.variants || [];
    const chosen = variants[selectedVariantIdx];
    const parsedPrice = Number(customVariantPrice.replace(/\D/g, '')) || (chosen ? chosen.price : item.price);
    const baseMinutes = Number(item.production_time_minutes || 0) || getDefaultProductionHours(item.name, item.category) * 60;
    const totalMinutes = baseMinutes + Number(chosen?.extra_minutes || 0);
    const serviceLabel = chosen ? `${item.name} (${chosen.label})` : item.name;
    const noteParts = [garmentDetail.trim(), item.description || ''].filter(Boolean);

    addToCart({
      id: crypto.randomUUID(),
      name: `${garment} — ${serviceLabel}`,
      price: parsedPrice,
      category: item.category,
      isCustom: false,
      details: {
        garment,
        serviceName: serviceLabel,
        hours: Math.max(0.5, Number((totalMinutes / 60).toFixed(2))),
        notes: noteParts.join(' · '),
      },
    });
    setExpandedItemId(null);
    setGarmentDetail('');
  };

  const handleAddCustomTimeService = () => {
    const garment = resolveActiveGarmentName();
    if (!garment) {
      setGarmentError(true);
      return;
    }
    const finalPrice = Number(customServicePrice.replace(/\D/g, '')) || 0;
    if (finalPrice <= 0) return;

    const srvName = customServiceName.trim() || 'Arreglo Especializado';
    addToCart({
      id: crypto.randomUUID(),
      name: `${garment} — ${srvName}`,
      price: finalPrice,
      category: 'Arreglo Especializado',
      isCustom: true,
      details: {
        garment,
        serviceName: srvName,
        hours: Number(customServiceHours) || 1,
        notes: garmentDetail.trim(),
      },
    });
    setCustomServiceName('');
    setCustomServicePrice('');
    setGarmentDetail('');
    setShowCustomTimeService(false);
  };

  // Selección de opción base en Diseño y Confección
  const handleSelectConfeccionBase = (item: UnifiedCatalogItem) => {
    setSelectedConfeccionId(item.id);
    if (!confeccionGarment.trim()) {
      setConfeccionGarment(item.name.trim());
    }
    setConfeccionPrice(Number(item.price || 0).toLocaleString('es-CL'));
    const mins = Number(item.production_time_minutes || 0);
    setConfeccionHours(mins > 0 ? String(Math.round((mins / 60) * 10) / 10) : '8');
  };

  const handleAddConfeccionToCart = () => {
    const finalPrice = Number(confeccionPrice.replace(/\D/g, '')) || 0;
    if (finalPrice <= 0) return;

    const garmentTitle = confeccionGarment.trim() || 'Diseño y Confección a Medida';
    addToCart({
      id: crypto.randomUUID(),
      name: garmentTitle,
      price: finalPrice,
      category: 'Diseño y Confección',
      isCustom: true,
      details: {
        garment: garmentTitle,
        serviceName: 'Diseño y Confección',
        hours: Number(confeccionHours) || 4,
        notes: confeccionNotes.trim(),
      },
    });
    setSelectedConfeccionId('');
    setConfeccionGarment('');
    setConfeccionPrice('');
    setConfeccionNotes('');
  };

  // Agrupar carrito por prenda para que la orden sea 100% clara
  const groupedCart = useMemo(() => {
    const groups: { garment: string; items: { item: CartItem; index: number }[] }[] = [];
    const map = new Map<string, { garment: string; items: { item: CartItem; index: number }[] }>();

    cart.forEach((item, index) => {
      const gName = item.details?.garment || item.name;
      if (!map.has(gName)) {
        const group = { garment: gName, items: [] as { item: CartItem; index: number }[] };
        map.set(gName, group);
        groups.push(group);
      }
      map.get(gName)!.items.push({ item, index });
    });
    return groups;
  }, [cart]);

  const total = cart.reduce((sum, item) => sum + item.price, 0);

  return (
    <div className="max-w-6xl mx-auto space-y-5 animate-in fade-in slide-in-from-bottom-4 duration-500">
      {/* Header + Selector de Tipo de Trabajo */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-200 pb-3">
        <div>
          <h2 className="font-serif text-2xl text-zinc-900">Prenda y Servicio</h2>
          <p className="text-zinc-500 text-xs">1° Elige si es compostura o confección · 2° Ingresa la prenda · 3° Agrega sus servicios.</p>
        </div>

        <div className="inline-flex p-1 bg-zinc-100 rounded-lg border border-zinc-200 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setWorkMode('compostura')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-all ${
              workMode === 'compostura' ? 'bg-zinc-900 text-white shadow-xs' : 'text-zinc-600 hover:text-zinc-900'
            }`}
          >
            <Scissors className="w-3.5 h-3.5" />
            <span>Compostura / Arreglo</span>
          </button>
          <button
            type="button"
            onClick={() => setWorkMode('confeccion')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-all ${
              workMode === 'confeccion' ? 'bg-zinc-900 text-white shadow-xs' : 'text-zinc-600 hover:text-zinc-900'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Diseño y Confección</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Columna Izquierda: Constructor de Prenda y Servicios */}
        <div className="lg:col-span-2 space-y-3">
          {workMode === 'compostura' ? (
            <>
              {/* BLOQUE 1: IDENTIFICAR LA PRENDA */}
              <div
                className={`bg-white border rounded-xl p-3.5 space-y-3 shadow-xs transition-colors ${
                  garmentError ? 'border-red-400 bg-red-50/30' : 'border-zinc-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-zinc-900 text-white text-[11px] font-bold flex items-center justify-center">
                      1
                    </span>
                    <span className="text-xs font-semibold text-zinc-900 uppercase tracking-wide">
                      Prenda del cliente
                    </span>
                  </div>
                  {(garmentLabel || garmentDetail) && (
                    <button
                      type="button"
                      onClick={() => {
                        setGarmentLabel('');
                        setGarmentDetail('');
                        setGarmentError(false);
                      }}
                      className="text-[11px] text-zinc-500 hover:text-zinc-900 flex items-center gap-1"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Nueva prenda
                    </button>
                  )}
                </div>

                {/* Chips rápidos de tipo de prenda */}
                <div className="flex flex-wrap gap-1.5">
                  {GARMENT_PRESETS.map((p) => {
                    const active = garmentType === p.label;
                    return (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => handleSelectGarmentPreset(p)}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                          active
                            ? 'bg-zinc-900 text-white'
                            : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200'
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>

                {/* Nombre identificador + Detalle opcional */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-zinc-600 mb-1">
                      Descripción / Color / Marca *
                    </label>
                    <input
                      type="text"
                      value={garmentLabel}
                      onChange={(e) => {
                        setGarmentLabel(e.target.value);
                        setGarmentError(false);
                      }}
                      placeholder={`Ej: ${garmentType === 'Jeans' ? 'Jeans Calvin Klein azul' : `${garmentType} negro`}`}
                      className="w-full px-3 py-1.5 bg-zinc-50 border border-zinc-200 rounded-lg text-sm focus:bg-white focus:border-zinc-900 outline-none"
                    />
                    {garmentError && (
                      <p className="text-[11px] text-red-600 mt-1 font-medium">
                        Ingresa primero la prenda (ej: "Jeans azul") para saber a qué prenda va el servicio.
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-zinc-600 mb-1">
                      Detalle para costurera (opcional)
                    </label>
                    <input
                      type="text"
                      value={garmentDetail}
                      onChange={(e) => setGarmentDetail(e.target.value)}
                      placeholder="Ej: Subir 3 cm, mantener ruedo..."
                      className="w-full px-3 py-1.5 bg-zinc-50 border border-zinc-200 rounded-lg text-sm focus:bg-white focus:border-zinc-900 outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* BLOQUE 2: SERVICIOS PARA ESTA PRENDA */}
              <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden shadow-xs">
                <div className="px-3.5 py-2.5 bg-zinc-50 border-b border-zinc-200 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="w-5 h-5 rounded-full bg-zinc-900 text-white text-[11px] font-bold flex items-center justify-center">
                        2
                      </span>
                      <span className="text-xs font-semibold text-zinc-900 uppercase tracking-wide">
                        Servicios para: <span className="text-emerald-700 normal-case">{resolveActiveGarmentName() || 'Selecciona prenda arriba'}</span>
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowCustomTimeService(!showCustomTimeService)}
                      className="text-[11px] font-medium text-zinc-700 hover:text-zinc-900 bg-white border border-zinc-200 px-2.5 py-1 rounded-md flex items-center gap-1"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Servicio fuera de lista (por tiempo)</span>
                    </button>
                  </div>

                  {/* Buscador + Categorías */}
                  {!showCustomTimeService && (
                    <div className="space-y-2">
                      <div className="relative">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 w-3.5 h-3.5" />
                        <input
                          type="text"
                          className="w-full pl-8 pr-8 py-1.5 bg-white border border-zinc-200 rounded-lg text-xs sm:text-sm focus:border-zinc-900 outline-none"
                          placeholder="Buscar servicio (ej: basta, cierre, cintura, mangas)..."
                          value={searchTerm}
                          onChange={(e) => setSearchTerm(e.target.value)}
                        />
                        {searchTerm && (
                          <button
                            onClick={() => setSearchTerm('')}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      <div className="flex gap-1.5 overflow-x-auto pb-0.5 custom-scrollbar">
                        <button
                          onClick={() => setSelectedCategory('')}
                          className={`px-2 py-0.5 rounded text-[11px] font-medium whitespace-nowrap transition-colors ${
                            selectedCategory === '' ? 'bg-zinc-900 text-white' : 'bg-white border border-zinc-200 text-zinc-600 hover:bg-zinc-100'
                          }`}
                        >
                          Todos ({composturaCatalog.length})
                        </button>
                        {categories.map((cat) => (
                          <button
                            key={cat}
                            onClick={() => setSelectedCategory(cat)}
                            className={`px-2 py-0.5 rounded text-[11px] font-medium whitespace-nowrap transition-colors ${
                              selectedCategory === cat ? 'bg-zinc-900 text-white' : 'bg-white border border-zinc-200 text-zinc-600 hover:bg-zinc-100'
                            }`}
                          >
                            {cat}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Servicio fuera de lista (Por Tiempo) */}
                {showCustomTimeService ? (
                  <div className="p-4 space-y-3 bg-white">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-semibold text-zinc-900 uppercase tracking-wide">
                        Arreglo especial calculado por tiempo
                      </h4>
                      <button onClick={() => setShowCustomTimeService(false)} className="text-xs text-zinc-500 hover:text-zinc-900">
                        Volver al listado
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-medium text-zinc-600 mb-1">Nombre del arreglo</label>
                        <input
                          type="text"
                          value={customServiceName}
                          onChange={(e) => setCustomServiceName(e.target.value)}
                          placeholder="Ej: Reconstrucción de bolsillo y cambio de forro"
                          className="w-full px-3 py-1.5 bg-zinc-50 border border-zinc-200 rounded-lg text-sm outline-none focus:bg-white focus:border-zinc-900"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-zinc-600 mb-1">Horas de taller</label>
                        <input
                          type="number"
                          step="0.5"
                          min="0.5"
                          value={customServiceHours}
                          onChange={(e) => setCustomServiceHours(e.target.value)}
                          className="w-full px-3 py-1.5 bg-zinc-50 border border-zinc-200 rounded-lg text-sm outline-none focus:bg-white focus:border-zinc-900"
                        />
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="text-xs text-zinc-500 flex items-center gap-2">
                        <span>
                          Sugerido ({customServiceHours || 0}h):{' '}
                          <strong className="text-emerald-700">${suggestedComposturaPrice.toLocaleString('es-CL')}</strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => setCustomServicePrice(suggestedComposturaPrice.toLocaleString('es-CL'))}
                          className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 hover:bg-emerald-200 font-medium"
                        >
                          Usar
                        </button>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="relative w-32">
                          <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-zinc-500">$</span>
                          <input
                            type="text"
                            value={customServicePrice}
                            onChange={(e) => handlePriceChange(e.target.value, setCustomServicePrice)}
                            placeholder="0"
                            className="w-full pl-6 pr-2.5 py-1.5 bg-white border border-zinc-300 rounded-lg text-sm font-bold outline-none focus:border-zinc-900"
                          />
                        </div>
                        <Button
                          size="sm"
                          className="bg-zinc-900 hover:bg-zinc-800 text-white"
                          onClick={handleAddCustomTimeService}
                          disabled={!customServicePrice || Number(customServicePrice.replace(/\./g, '')) <= 0}
                        >
                          Agregar al Carro
                        </Button>
                      </div>
                    </div>
                  </div>
                ) : (
                  /* Lista Compacta de Compostura */
                  <div className="divide-y divide-zinc-100 max-h-[340px] overflow-y-auto custom-scrollbar">
                    {isLoading ? (
                      <div className="py-10 text-center text-zinc-400 text-sm">Cargando catálogo...</div>
                    ) : filteredCompostura.length === 0 ? (
                      <div className="py-10 text-center text-zinc-400 text-sm">No se encontraron servicios para "{searchTerm}".</div>
                    ) : (
                      filteredCompostura.map((item) => {
                        const hasRangeOrVariants =
                          (item.variants && item.variants.length > 0) ||
                          (item.price_max != null && item.price_max > item.price);
                        const isExpanded = expandedItemId === item.id;
                        const priceLabel = formatCatalogPrice(item);

                        const minP = Number(item.price || 0);
                        const maxVariantP = item.variants?.length
                          ? Math.max(...item.variants.map((v) => v.price))
                          : minP;
                        const maxP = Math.max(Number(item.price_max || 0), maxVariantP, minP);
                        const numericSelectedPrice = Number(customVariantPrice.replace(/\D/g, '')) || minP;

                        return (
                          <div key={item.id} className={isExpanded ? 'bg-zinc-50/80' : 'hover:bg-zinc-50/60 transition-colors'}>
                            <div className="flex items-center justify-between gap-2.5 px-3 sm:px-3.5 py-2">
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5">
                                  <span className="text-xs sm:text-sm font-medium text-zinc-900 truncate">{item.name}</span>
                                  {!selectedCategory && (
                                    <span className="hidden md:inline-block shrink-0 text-[10px] px-1.5 py-0.5 rounded bg-zinc-100 text-zinc-500 font-medium">
                                      {item.category}
                                    </span>
                                  )}
                                </div>
                                {item.description && (
                                  <p className="text-[11px] text-zinc-400 truncate mt-0.5">{item.description}</p>
                                )}
                              </div>

                              <div className="hidden sm:flex items-center gap-1 text-xs text-zinc-500 shrink-0 w-12 justify-center">
                                <Clock className="w-3 h-3 text-zinc-400" />
                                <span>{formatMinutesShort(item.production_time_minutes)}</span>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                <span className="text-xs sm:text-sm font-semibold text-zinc-900 tabular-nums whitespace-nowrap">
                                  {priceLabel}
                                </span>
                                {hasRangeOrVariants ? (
                                  <button
                                    type="button"
                                    onClick={() => handleRowAction(item)}
                                    className={`px-2 sm:px-2.5 py-1 rounded-md text-[11px] sm:text-xs font-medium flex items-center gap-1 transition-colors shrink-0 ${
                                      isExpanded
                                        ? 'bg-zinc-900 text-white'
                                        : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
                                    }`}
                                  >
                                    <span>Elegir</span>
                                    {isExpanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => handleRowAction(item)}
                                    title="Agregar a la prenda"
                                    className="w-7 h-7 rounded-md bg-zinc-100 text-zinc-700 flex items-center justify-center hover:bg-zinc-900 hover:text-white transition-colors shrink-0"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>

                            {isExpanded && hasRangeOrVariants && (
                              <div className="px-3 sm:px-3.5 pb-3 pt-2 border-t border-zinc-200/70 bg-white space-y-2.5 animate-in fade-in duration-150">
                                {item.variants && item.variants.length > 0 && (
                                  <div className="flex flex-wrap gap-1.5">
                                    {item.variants.map((variant, idx) => {
                                      const active = selectedVariantIdx === idx && numericSelectedPrice === variant.price;
                                      return (
                                        <button
                                          key={variant.label}
                                          type="button"
                                          onClick={() => handleSelectVariant(variant, idx)}
                                          className={`px-2.5 py-1 rounded-lg text-[11px] sm:text-xs border text-left transition-all flex items-center gap-1.5 ${
                                            active
                                              ? 'border-zinc-900 bg-zinc-900 text-white font-medium shadow-xs'
                                              : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300'
                                          }`}
                                        >
                                          {active && <Check className="w-3 h-3 text-emerald-400 shrink-0" />}
                                          <span>{variant.label}</span>
                                          <span className={active ? 'text-zinc-300 font-semibold' : 'text-zinc-900 font-semibold'}>
                                            ${variant.price.toLocaleString('es-CL')}
                                          </span>
                                        </button>
                                      );
                                    })}
                                  </div>
                                )}

                                {maxP > minP && (
                                  <div className="bg-zinc-50 border border-zinc-200 rounded-lg p-2.5 space-y-1.5">
                                    <div className="flex items-center justify-between text-[11px]">
                                      <span className="text-zinc-500 font-medium">Desliza para definir precio exacto:</span>
                                      <span className="text-sm font-bold text-zinc-900 tabular-nums">
                                        ${numericSelectedPrice.toLocaleString('es-CL')}
                                      </span>
                                    </div>
                                    <input
                                      type="range"
                                      min={minP}
                                      max={maxP}
                                      step={500}
                                      value={Math.min(maxP, Math.max(minP, numericSelectedPrice))}
                                      onChange={(e) => setCustomVariantPrice(Number(e.target.value).toLocaleString('es-CL'))}
                                      className="w-full h-2 bg-zinc-200 rounded-lg appearance-none cursor-pointer accent-zinc-900"
                                    />
                                    <div className="flex justify-between text-[10px] text-zinc-400 tabular-nums">
                                      <span>Mín ${minP.toLocaleString('es-CL')}</span>
                                      <span>Máx ${maxP.toLocaleString('es-CL')}</span>
                                    </div>
                                  </div>
                                )}

                                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                                  <div className="flex items-center gap-2">
                                    <span className="text-[11px] text-zinc-500">Monto final:</span>
                                    <div className="relative w-28">
                                      <span className="absolute left-2 top-1/2 -translate-y-1/2 text-xs text-zinc-400">$</span>
                                      <input
                                        type="text"
                                        value={customVariantPrice}
                                        onChange={(e) => handlePriceChange(e.target.value, setCustomVariantPrice)}
                                        className="w-full pl-5 pr-2 py-1 bg-white border border-zinc-300 rounded-md text-xs font-bold text-zinc-900 outline-none focus:border-zinc-900"
                                      />
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-1.5 ml-auto">
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="ghost"
                                      className="h-7 text-xs text-zinc-500"
                                      onClick={() => setExpandedItemId(null)}
                                    >
                                      Cancelar
                                    </Button>
                                    <Button
                                      type="button"
                                      size="sm"
                                      className="h-7 text-xs bg-zinc-900 hover:bg-zinc-800 text-white"
                                      onClick={() => handleAddVariantToCart(item)}
                                    >
                                      Agregar al Carro
                                    </Button>
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            </>
          ) : (
            /* MODO DISEÑO Y CONFECCIÓN */
            <div className="bg-white border border-zinc-200 rounded-xl p-4 space-y-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 pb-3">
                <div>
                  <h3 className="text-sm font-semibold text-zinc-900">Opciones y Valores Base de Confección</h3>
                  <p className="text-[11px] text-zinc-500">Selecciona una base del catálogo o abre la calculadora de alta costura.</p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                  onClick={() => setIsHcModalOpen(true)}
                >
                  <Sparkles className="w-3.5 h-3.5 mr-1.5" />
                  Calculadora Alta Costura
                </Button>
              </div>

              {/* Lista compacta de opciones base de confección */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[210px] overflow-y-auto custom-scrollbar pr-1">
                {confeccionCatalog.map((item) => {
                  const active = selectedConfeccionId === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectConfeccionBase(item)}
                      className={`p-2.5 rounded-lg border text-left transition-all flex items-center justify-between gap-2 ${
                        active
                          ? 'border-zinc-900 bg-zinc-900 text-white shadow-xs'
                          : 'border-zinc-200 bg-zinc-50/70 hover:bg-white hover:border-zinc-300'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className={`text-xs font-semibold truncate ${active ? 'text-white' : 'text-zinc-900'}`}>
                          {item.name}
                        </p>
                        <p className={`text-[10px] truncate ${active ? 'text-zinc-300' : 'text-zinc-400'}`}>
                          {item.category} · {formatMinutesShort(item.production_time_minutes)}
                        </p>
                      </div>
                      <span className={`text-xs font-bold shrink-0 tabular-nums ${active ? 'text-emerald-300' : 'text-zinc-900'}`}>
                        Desde ${Number(item.price || 0).toLocaleString('es-CL')}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Formulario de la confección elegida */}
              <div className="border-t border-zinc-100 pt-3 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-zinc-600 mb-1">Prenda / Diseño a confeccionar *</label>
                    <input
                      type="text"
                      value={confeccionGarment}
                      onChange={(e) => setConfeccionGarment(e.target.value)}
                      placeholder="Ej: Vestido Fiesta largo gasa verde esmeralda"
                      className="w-full px-3 py-1.5 bg-zinc-50 border border-zinc-200 rounded-lg text-sm focus:bg-white focus:border-zinc-900 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-zinc-600 mb-1">Horas de Taller</label>
                    <input
                      type="number"
                      step="0.5"
                      min="1"
                      value={confeccionHours}
                      onChange={(e) => setConfeccionHours(e.target.value)}
                      className="w-full px-3 py-1.5 bg-zinc-50 border border-zinc-200 rounded-lg text-sm focus:bg-white focus:border-zinc-900 outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-zinc-600 mb-1">Detalle del diseño / telas (opcional)</label>
                  <textarea
                    value={confeccionNotes}
                    onChange={(e) => setConfeccionNotes(e.target.value)}
                    placeholder="Escote, tipo de tela, forro, medidas especiales..."
                    className="w-full px-3 py-1.5 bg-zinc-50 border border-zinc-200 rounded-lg text-sm focus:bg-white focus:border-zinc-900 outline-none resize-none h-16"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs text-zinc-500 flex items-center gap-2">
                    <span>
                      Ref. por tiempo ({confeccionHours || 0}h):{' '}
                      <strong className="text-emerald-700">${suggestedConfeccionPrice.toLocaleString('es-CL')}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => setConfeccionPrice(suggestedConfeccionPrice.toLocaleString('es-CL'))}
                      className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 hover:bg-emerald-200 font-medium"
                    >
                      Usar
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="relative w-36">
                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-zinc-500">$</span>
                      <input
                        type="text"
                        value={confeccionPrice}
                        onChange={(e) => handlePriceChange(e.target.value, setConfeccionPrice)}
                        placeholder="0"
                        className="w-full pl-6 pr-2.5 py-1.5 bg-white border border-emerald-300 rounded-lg text-sm font-bold text-zinc-900 outline-none"
                      />
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      className="bg-zinc-900 hover:bg-zinc-800 text-white"
                      onClick={handleAddConfeccionToCart}
                      disabled={!confeccionPrice || Number(confeccionPrice.replace(/\./g, '')) <= 0}
                    >
                      Agregar al Carro
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Columna Derecha: Carrito Agrupado por Prenda */}
        <div className="lg:col-span-1">
          <div className="bg-white border border-zinc-200 rounded-xl shadow-sm overflow-hidden flex flex-col min-h-[240px] lg:h-[540px]">
            <div className="px-4 py-3 border-b border-zinc-100 bg-zinc-50 flex items-center gap-2">
              <ShoppingCart className="w-4 h-4 text-zinc-500" />
              <h3 className="font-semibold text-sm text-zinc-900">Resumen Orden</h3>
              <span className="ml-auto bg-zinc-200 text-zinc-700 text-xs px-2 py-0.5 rounded-full font-medium">
                {cart.length}
              </span>
            </div>

            <div className="p-3 flex-1 overflow-y-auto custom-scrollbar space-y-3">
              {cart.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-zinc-400 space-y-2 py-8">
                  <Shirt className="w-7 h-7 opacity-20" />
                  <p className="text-xs text-center">Ingresa una prenda y agrega sus servicios</p>
                </div>
              ) : (
                groupedCart.map((group) => (
                  <div key={group.garment} className="border border-zinc-200 rounded-lg overflow-hidden bg-zinc-50/60">
                    <div className="px-2.5 py-1.5 bg-zinc-100 border-b border-zinc-200 flex items-center gap-1.5">
                      <Shirt className="w-3.5 h-3.5 text-zinc-600 shrink-0" />
                      <span className="text-xs font-bold text-zinc-900 truncate">{group.garment}</span>
                    </div>
                    <div className="divide-y divide-zinc-100">
                      {group.items.map(({ item, index }) => (
                        <div key={item.id} className="flex items-start gap-2 p-2.5 bg-white">
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-medium text-zinc-900 leading-snug">
                              {item.details?.serviceName || item.name}
                            </p>
                            <div className="flex items-center gap-2 mt-0.5">
                              <span className="text-[10px] text-zinc-500">{item.category}</span>
                              {item.details?.hours ? (
                                <span className="text-[10px] text-zinc-400">· {item.details.hours}h</span>
                              ) : null}
                            </div>
                            {item.details?.notes && (
                              <p className="text-[10px] text-zinc-400 mt-0.5 italic leading-tight line-clamp-2">
                                {item.details.notes}
                              </p>
                            )}
                            <p className="text-xs font-semibold text-emerald-700 mt-1">${item.price.toLocaleString('es-CL')}</p>
                          </div>
                          <button
                            onClick={() => removeFromCart(index)}
                            className="w-6 h-6 rounded bg-zinc-50 border border-zinc-200 flex items-center justify-center text-zinc-400 hover:text-red-500 hover:border-red-200 transition-colors shrink-0"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="p-3.5 border-t border-zinc-100 bg-white">
              {cart.some((i) => i.isCustom || i.category?.toLowerCase().includes('alta costura') || i.category?.toLowerCase().includes('confección')) && (
                <div className="mb-3 p-2.5 rounded-lg border border-rose-200 bg-rose-50/60 space-y-2">
                  <label className="flex items-center justify-between cursor-pointer select-none">
                    <span className="text-[11px] font-bold text-rose-900 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-rose-600" />
                      Crear Ficha y Portal Alta Costura
                    </span>
                    <input
                      type="checkbox"
                      checked={bridalConfig.enabled}
                      onChange={(e) => setBridalConfig({ ...bridalConfig, enabled: e.target.checked })}
                      className="w-4 h-4 accent-rose-600 rounded cursor-pointer"
                    />
                  </label>
                  {bridalConfig.enabled && (
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <div>
                        <span className="block text-[9px] uppercase font-bold text-rose-700 mb-1">Tipo de Evento</span>
                        <select
                          value={bridalConfig.projectType}
                          onChange={(e) => setBridalConfig({ ...bridalConfig, projectType: e.target.value })}
                          className="w-full text-xs bg-white border border-rose-200 rounded px-2 py-1 outline-none"
                        >
                          <option value="novia">Novia</option>
                          <option value="madrina">Madrina</option>
                          <option value="graduacion">Graduación</option>
                        </select>
                      </div>
                      <div>
                        <span className="block text-[9px] uppercase font-bold text-rose-700 mb-1">Fecha Evento *</span>
                        <input
                          type="date"
                          value={bridalConfig.eventDate}
                          onChange={(e) => setBridalConfig({ ...bridalConfig, eventDate: e.target.value })}
                          className="w-full text-xs bg-white border border-rose-200 rounded px-2 py-1 outline-none"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="flex justify-between items-center mb-3">
                <span className="text-xs font-medium text-zinc-500">Total a Pagar</span>
                <span className="text-lg font-bold text-zinc-900 tabular-nums">${total.toLocaleString('es-CL')}</span>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" className="px-3 h-9" onClick={() => setCurrentStep(1)}>
                  <ArrowLeft className="w-4 h-4" />
                </Button>
                <Button
                  className="flex-1 h-9 bg-zinc-900 hover:bg-zinc-800 text-white text-sm"
                  onClick={() => setCurrentStep(3)}
                  disabled={cart.length === 0}
                >
                  Continuar <ArrowRight className="w-4 h-4 ml-1.5" />
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <HauteCoutureModal
        isOpen={isHcModalOpen}
        onClose={() => setIsHcModalOpen(false)}
        onAddToCart={addToCart}
      />
    </div>
  );
}
