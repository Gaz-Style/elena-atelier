'use client';

import React, { useState, useEffect } from 'react';
import { usePOS } from './POSContext';
import { getCatalog } from '@/app/admin/catalog/actions';
import { ShoppingCart, Plus, Search, ArrowRight, ArrowLeft, Tag, X, Sparkles, ChevronRight, ChevronDown, Clock, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { HauteCoutureModal } from './HauteCoutureModal';
import { formatCatalogPrice } from '@/lib/catalog/catalog-enrichment';
import type { CatalogVariant, UnifiedCatalogItem } from '@/lib/catalog/types';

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
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [isLoading, setIsLoading] = useState(true);

  // Selector inline para ítems con rango / variantes
  const [expandedItemId, setExpandedItemId] = useState<string | null>(null);
  const [selectedVariantIdx, setSelectedVariantIdx] = useState<number>(0);
  const [customVariantPrice, setCustomVariantPrice] = useState<string>('');

  // Modo Manual (Trabajo especial por tiempo)
  const [showManual, setShowManual] = useState(false);
  const [isHcModalOpen, setIsHcModalOpen] = useState(false);
  const [workType, setWorkType] = useState('Arreglo Especializado');
  const [manualName, setManualName] = useState('');
  const [manualPrice, setManualPrice] = useState('');
  const [manualHours, setManualHours] = useState('2');
  const [manualNotes, setManualNotes] = useState('');
  const [showPrendaDropdown, setShowPrendaDropdown] = useState(false);

  const hourlyRate = atelierConfig?.labor_hourly_rate || 25000;
  const marginPercentage = atelierConfig?.default_margin_percentage || 0;
  const suggestedPrice = React.useMemo(() => {
    const hours = Number(manualHours) || 0;
    const baseCost = hours * hourlyRate;
    const raw = marginPercentage > 0 ? baseCost / (1 - marginPercentage / 100) : baseCost;
    // Redondeo limpio a múltiplos de $500
    return Math.round(raw / 500) * 500;
  }, [manualHours, hourlyRate, marginPercentage]);

  useEffect(() => {
    getCatalog(true).then((res) => {
      setCatalog(res);
      setIsLoading(false);
    });
  }, []);

  const categories = Array.from(new Set(catalog.map((c) => c.category.trim()))).sort();

  const filteredCatalog = catalog.filter((item) => {
    const matchesSearch =
      item.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (item.description || '').toLowerCase().includes(searchTerm.toLowerCase());
    const matchesCategory = selectedCategory ? item.category.trim() === selectedCategory : true;
    return matchesSearch && matchesCategory;
  });

  const handleRowAction = (item: UnifiedCatalogItem) => {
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

    addToCart({
      id: crypto.randomUUID(),
      name: item.name,
      price: item.price,
      category: item.category,
      isCustom: false,
      details: {
        hours: calculatedHours,
        notes: item.description || '',
      },
    });
  };

  const handleSelectVariant = (variant: CatalogVariant, idx: number) => {
    setSelectedVariantIdx(idx);
    setCustomVariantPrice(variant.price.toLocaleString('es-CL'));
  };

  const handleAddVariantToCart = (item: UnifiedCatalogItem) => {
    const variants = item.variants || [];
    const chosen = variants[selectedVariantIdx];
    const parsedPrice = Number(customVariantPrice.replace(/\D/g, '')) || (chosen ? chosen.price : item.price);
    const baseMinutes = Number(item.production_time_minutes || 0) || getDefaultProductionHours(item.name, item.category) * 60;
    const totalMinutes = baseMinutes + Number(chosen?.extra_minutes || 0);

    addToCart({
      id: crypto.randomUUID(),
      name: chosen ? `${item.name} — ${chosen.label}` : item.name,
      price: parsedPrice,
      category: item.category,
      isCustom: false,
      details: {
        hours: Math.max(0.5, Number((totalMinutes / 60).toFixed(2))),
        notes: item.description || '',
      },
    });
    setExpandedItemId(null);
  };

  const handlePriceChange = (val: string, setter: (v: string) => void) => {
    const digitsOnly = val.replace(/\D/g, '');
    if (!digitsOnly) {
      setter('');
      return;
    }
    setter(parseInt(digitsOnly, 10).toLocaleString('es-CL'));
  };

  const handleAddManual = () => {
    const finalName = manualName.trim() || workType;
    const finalPrice = Number(manualPrice.replace(/\./g, '')) || 0;

    if (finalPrice <= 0) {
      alert('Debes ingresar un precio mayor a $0 para añadir el trabajo manual.');
      return;
    }

    addToCart({
      id: crypto.randomUUID(),
      name: finalName,
      price: finalPrice,
      category: workType,
      isCustom: true,
      details: { hours: Number(manualHours) || 0, notes: manualNotes.trim() },
    });
    setManualName('');
    setManualNotes('');
    setManualPrice('');
    setManualHours('2');
    setShowManual(false);
  };

  const total = cart.reduce((sum, item) => sum + item.price, 0);

  return (
    <div className="max-w-6xl mx-auto space-y-5 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-zinc-200 pb-3">
        <div>
          <h2 className="font-serif text-2xl text-zinc-900">Servicios y Prendas</h2>
          <p className="text-zinc-500 text-xs">Catálogo unificado · Selecciona un arreglo o elige variante si tiene rango.</p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant={showManual ? 'default' : 'outline'}
            className={`h-8 text-xs ${showManual ? 'bg-zinc-900 text-white' : ''}`}
            onClick={() => setShowManual(!showManual)}
          >
            <Plus className="w-3.5 h-3.5 mr-1.5" />
            Manual (Por Tiempo)
          </Button>
          <Button
            size="sm"
            className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
            onClick={() => setIsHcModalOpen(true)}
          >
            <Sparkles className="w-3.5 h-3.5 mr-1.5" />
            Alta Costura
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Columna Izquierda: Lista Compacta tipo App */}
        <div className="lg:col-span-2 space-y-3">
          {/* Buscador + Filtros */}
          <div className="space-y-2">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 w-4 h-4" />
              <input
                type="text"
                className="w-full pl-9 pr-8 py-2 bg-white border border-zinc-200 rounded-lg text-sm focus:ring-2 focus:ring-zinc-900/15 focus:border-zinc-900 outline-none"
                placeholder="Buscar arreglo, prenda o detalle..."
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

            <div className="flex gap-1.5 overflow-x-auto pb-1 custom-scrollbar">
              <button
                onClick={() => setSelectedCategory('')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                  selectedCategory === '' ? 'bg-zinc-900 text-white' : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200'
                }`}
              >
                Todos ({catalog.length})
              </button>
              {categories.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                    selectedCategory === cat ? 'bg-zinc-900 text-white' : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* Formulario Manual (Casos Especiales por Tiempo) */}
          {showManual && (
            <div className="bg-zinc-50 border border-zinc-200 p-4 rounded-xl flex flex-col gap-3 animate-in slide-in-from-top-2 shadow-sm">
              <div className="flex items-center justify-between border-b border-zinc-200 pb-2">
                <div className="flex items-center gap-2">
                  <Tag className="w-4 h-4 text-emerald-600" />
                  <h4 className="font-semibold text-zinc-900 text-sm">Trabajo Especial (Cálculo por Tiempo)</h4>
                </div>
                <button onClick={() => setShowManual(false)} className="text-zinc-400 hover:text-zinc-600">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Tipo de Trabajo</label>
                  <select
                    value={workType}
                    onChange={(e) => setWorkType(e.target.value)}
                    className="w-full px-3 py-1.5 bg-white border border-zinc-200 rounded-lg text-sm focus:border-emerald-500 outline-none"
                  >
                    <option value="Arreglo Especializado">Arreglo Especializado</option>
                    <option value="Diseño y Confección">Diseño y Confección</option>
                    <option value="Catálogo de Servicios">Catálogo de Servicios</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Horas de Taller</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0.5"
                    className="w-full px-3 py-1.5 bg-white border border-zinc-200 rounded-lg text-sm focus:border-emerald-500 outline-none"
                    value={manualHours}
                    onChange={(e) => setManualHours(e.target.value)}
                  />
                </div>
              </div>

              <div className="relative">
                <label className="block text-xs font-medium text-zinc-700 mb-1">Prenda / Servicio</label>
                <input
                  type="text"
                  className="w-full px-3 py-1.5 bg-white border border-zinc-200 rounded-lg text-sm focus:border-emerald-500 outline-none"
                  placeholder="Ej: Vestido seda, ajuste complejo de hombro..."
                  value={manualName}
                  onChange={(e) => {
                    setManualName(e.target.value);
                    setShowPrendaDropdown(true);
                  }}
                  onFocus={() => setShowPrendaDropdown(true)}
                  onBlur={() => setTimeout(() => setShowPrendaDropdown(false), 200)}
                />
                {showPrendaDropdown && manualName.length > 0 && (
                  <div className="absolute z-10 w-full mt-1 bg-white border border-zinc-200 rounded-lg shadow-lg max-h-40 overflow-y-auto custom-scrollbar">
                    {['Pantalón', 'Blusa', 'Polera', 'Vestido', 'Chaqueta', 'Abrigo', 'Falda', 'Traje', 'Camisa', 'Jeans', 'Parka']
                      .filter((p) => p.toLowerCase().includes(manualName.toLowerCase()))
                      .map((prenda) => (
                        <div
                          key={prenda}
                          className="px-3 py-1.5 text-sm hover:bg-emerald-50 cursor-pointer"
                          onClick={() => {
                            setManualName(prenda);
                            setShowPrendaDropdown(false);
                          }}
                        >
                          {prenda}
                        </div>
                      ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">Instrucción para Taller</label>
                <textarea
                  className="w-full px-3 py-1.5 bg-white border border-zinc-200 rounded-lg text-sm focus:border-emerald-500 outline-none resize-none h-16"
                  placeholder="Detalle exacto del ajuste o confección..."
                  value={manualNotes}
                  onChange={(e) => setManualNotes(e.target.value)}
                />
              </div>

              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pt-1">
                <div className="text-xs text-zinc-500 flex items-center gap-2">
                  <span>
                    Sugerido ({manualHours || 0}h): <strong className="text-emerald-700">${suggestedPrice.toLocaleString('es-CL')}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setManualPrice(suggestedPrice.toLocaleString('es-CL'))}
                    className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 hover:bg-emerald-200 font-medium transition-colors"
                  >
                    Usar
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <div className="relative w-36">
                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-zinc-500">$</span>
                    <input
                      type="text"
                      className="w-full pl-6 pr-2.5 py-1.5 bg-white border border-emerald-300 rounded-lg text-sm font-bold text-zinc-900 outline-none"
                      placeholder="0"
                      value={manualPrice}
                      onChange={(e) => handlePriceChange(e.target.value, setManualPrice)}
                    />
                  </div>
                  <Button
                    size="sm"
                    className="bg-emerald-600 hover:bg-emerald-700 text-white"
                    onClick={handleAddManual}
                    disabled={!manualPrice || Number(manualPrice.replace(/\./g, '')) <= 0}
                  >
                    Añadir
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* Lista Limpia Compacta */}
          {!showManual && (
            <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden shadow-sm">
              <div className="hidden sm:grid grid-cols-12 px-3.5 py-2 bg-zinc-50 border-b border-zinc-200 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                <div className="col-span-7">Servicio</div>
                <div className="col-span-2 text-center">Taller</div>
                <div className="col-span-3 text-right">Precio / Acción</div>
              </div>

              <div className="divide-y divide-zinc-100 max-h-[430px] overflow-y-auto custom-scrollbar">
                {isLoading ? (
                  <div className="py-10 text-center text-zinc-400 text-sm">Cargando catálogo...</div>
                ) : filteredCatalog.length === 0 ? (
                  <div className="py-10 text-center text-zinc-400 text-sm">No se encontraron servicios para "{searchTerm}".</div>
                ) : (
                  filteredCatalog.map((item) => {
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
                        {/* Fila compacta 100% responsive */}
                        <div className="flex items-center justify-between gap-2.5 px-3 sm:px-3.5 py-2.5">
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
                                title="Agregar al pedido"
                                className="w-7 h-7 rounded-md bg-zinc-100 text-zinc-700 flex items-center justify-center hover:bg-zinc-900 hover:text-white transition-colors shrink-0"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Selector Inline de Variantes + Barra Deslizante Mín-Máx */}
                        {isExpanded && hasRangeOrVariants && (
                          <div className="px-3 sm:px-3.5 pb-3 pt-2 border-t border-zinc-200/70 bg-white space-y-2.5 animate-in fade-in duration-150">
                            {item.variants && item.variants.length > 0 && (
                              <>
                                <p className="text-[11px] font-medium text-zinc-500">Opciones rápidas:</p>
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
                              </>
                            )}

                            {/* Barra deslizante entre Mínimo y Máximo */}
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
                                  Agregar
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
            </div>
          )}
        </div>

        {/* Columna Derecha: Carrito */}
        <div className="lg:col-span-1">
          <div className="bg-white border border-zinc-200 rounded-xl shadow-sm overflow-hidden flex flex-col min-h-[220px] lg:h-[510px]">
            <div className="px-4 py-3 border-b border-zinc-100 bg-zinc-50 flex items-center gap-2">
              <ShoppingCart className="w-4 h-4 text-zinc-500" />
              <h3 className="font-semibold text-sm text-zinc-900">Resumen Orden</h3>
              <span className="ml-auto bg-zinc-200 text-zinc-700 text-xs px-2 py-0.5 rounded-full font-medium">
                {cart.length}
              </span>
            </div>

            <div className="p-3 flex-1 overflow-y-auto custom-scrollbar space-y-2">
              {cart.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-zinc-400 space-y-2">
                  <ShoppingCart className="w-7 h-7 opacity-20" />
                  <p className="text-xs">Selecciona servicios de la lista</p>
                </div>
              ) : (
                cart.map((item, idx) => (
                  <div key={item.id} className="flex items-start gap-2.5 bg-zinc-50 border border-zinc-100 p-2.5 rounded-lg">
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold text-zinc-900 leading-snug">{item.name}</p>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="text-[10px] text-zinc-500">{item.category}</span>
                        {item.details?.hours ? (
                          <span className="text-[10px] text-zinc-400">· {item.details.hours}h</span>
                        ) : null}
                      </div>
                      {item.details?.notes && (
                        <p className="text-[10px] text-zinc-400 mt-1 italic leading-tight line-clamp-2">
                          {item.details.notes}
                        </p>
                      )}
                      <p className="text-xs font-semibold text-emerald-700 mt-1">${item.price.toLocaleString('es-CL')}</p>
                    </div>
                    <button
                      onClick={() => removeFromCart(idx)}
                      className="w-6 h-6 rounded bg-white border border-zinc-200 flex items-center justify-center text-zinc-400 hover:text-red-500 hover:border-red-200 transition-colors shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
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
