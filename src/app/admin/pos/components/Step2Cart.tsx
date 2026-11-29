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
  Pencil,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { HauteCoutureModal } from './HauteCoutureModal';
import { formatCatalogPrice } from '@/lib/catalog/catalog-enrichment';
import type { CatalogVariant, UnifiedCatalogItem } from '@/lib/catalog/types';

type WorkMode = 'compostura' | 'confeccion';

interface GarmentServiceLine {
  id: string;
  name: string;
  price: number;
  category: string;
  hours: number;
}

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
  const { cart, addToCart, removeFromCart, updateCartItem, setCurrentStep, atelierConfig, bridalConfig, setBridalConfig } = usePOS();
  const [catalog, setCatalog] = useState<UnifiedCatalogItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Momento B: Modal / Vista enfocada para ingresar o editar 1 Prenda
  const [isBuilderOpen, setIsBuilderOpen] = useState(false);
  const [editingCartIndex, setEditingCartIndex] = useState<number | null>(null);
  const [workMode, setWorkMode] = useState<WorkMode>('compostura');

  // Datos de la prenda en construcción
  const [garmentType, setGarmentType] = useState<string>('Pantalón');
  const [garmentLabel, setGarmentLabel] = useState<string>('');
  const [garmentNote, setGarmentNote] = useState<string>('');
  const [garmentError, setGarmentError] = useState<boolean>(false);
  const [selectedServices, setSelectedServices] = useState<GarmentServiceLine[]>([]);

  // Catálogo dentro del configurador (Compostura)
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [expandedItemId, setExpandedItemId] = useState<string | null>(null);
  const [selectedVariantIdx, setSelectedVariantIdx] = useState<number>(0);
  const [customVariantPrice, setCustomVariantPrice] = useState<string>('');

  // Servicio por tiempo (fuera de lista en Compostura)
  const [showCustomTimeService, setShowCustomTimeService] = useState(false);
  const [customServiceName, setCustomServiceName] = useState('');
  const [customServiceHours, setCustomServiceHours] = useState('1.5');
  const [customServicePrice, setCustomServicePrice] = useState('');

  // Diseño y Confección dentro del configurador
  const [selectedConfeccionId, setSelectedConfeccionId] = useState<string>('');
  const [confeccionPrice, setConfeccionPrice] = useState<string>('');
  const [confeccionHours, setConfeccionHours] = useState<string>('8');
  const [isHcModalOpen, setIsHcModalOpen] = useState(false);

  const hourlyRate = atelierConfig?.labor_hourly_rate || 25000;
  const marginPercentage = atelierConfig?.default_margin_percentage || 0;

  const calcSuggestedPrice = (hoursStr: string) => {
    const hours = Number(hoursStr) || 0;
    const baseCost = hours * hourlyRate;
    const raw = marginPercentage > 0 ? baseCost / (1 - marginPercentage / 100) : baseCost;
    return Math.round(raw / 500) * 500;
  };

  const suggestedComposturaPrice = useMemo(
    () => calcSuggestedPrice(customServiceHours),
    [customServiceHours, hourlyRate, marginPercentage]
  );
  const suggestedConfeccionPrice = useMemo(
    () => calcSuggestedPrice(confeccionHours),
    [confeccionHours, hourlyRate, marginPercentage]
  );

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

  const handlePriceChange = (val: string, setter: (v: string) => void) => {
    const digitsOnly = val.replace(/\D/g, '');
    if (!digitsOnly) {
      setter('');
      return;
    }
    setter(parseInt(digitsOnly, 10).toLocaleString('es-CL'));
  };

  const resetBuilder = (mode: WorkMode) => {
    setEditingCartIndex(null);
    setWorkMode(mode);
    setGarmentType('Pantalón');
    setGarmentLabel('');
    setGarmentNote('');
    setGarmentError(false);
    setSelectedServices([]);
    setSearchTerm('');
    setSelectedCategory(mode === 'compostura' ? 'Pantalones' : '');
    setExpandedItemId(null);
    setShowCustomTimeService(false);
    setCustomServiceName('');
    setCustomServicePrice('');
    setCustomServiceHours('1.5');
    setSelectedConfeccionId('');
    setConfeccionPrice('');
    setConfeccionHours('8');
  };

  const openNewGarmentBuilder = (mode: WorkMode = 'compostura') => {
    resetBuilder(mode);
    setIsBuilderOpen(true);
  };

  const openEditGarmentBuilder = (item: CartItem, idx: number) => {
    const mode: WorkMode = item.details?.workMode === 'confeccion' || item.category === 'Diseño y Confección' ? 'confeccion' : 'compostura';
    resetBuilder(mode);
    setEditingCartIndex(idx);
    setGarmentLabel(item.details?.garment || item.name);
    setGarmentNote(item.details?.rawNote || '');
    if (mode === 'compostura') {
      setSelectedCategory('');
      if (Array.isArray(item.details?.services) && item.details.services.length > 0) {
        setSelectedServices(item.details.services);
      } else {
        setSelectedServices([
          {
            id: crypto.randomUUID(),
            name: item.details?.serviceName || item.name,
            price: item.price,
            category: item.category,
            hours: item.details?.hours || 1,
          },
        ]);
      }
    } else {
      setConfeccionPrice(Number(item.price || 0).toLocaleString('es-CL'));
      setConfeccionHours(String(item.details?.hours || 8));
    }
    setIsBuilderOpen(true);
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

    setSelectedServices((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        name: item.name,
        price: item.price,
        category: item.category,
        hours: calculatedHours,
      },
    ]);
  };

  const handleSelectVariant = (variant: CatalogVariant, idx: number) => {
    setSelectedVariantIdx(idx);
    setCustomVariantPrice(variant.price.toLocaleString('es-CL'));
  };

  const handleAddVariantService = (item: UnifiedCatalogItem) => {
    const variants = item.variants || [];
    const chosen = variants[selectedVariantIdx];
    const parsedPrice = Number(customVariantPrice.replace(/\D/g, '')) || (chosen ? chosen.price : item.price);
    const baseMinutes = Number(item.production_time_minutes || 0) || getDefaultProductionHours(item.name, item.category) * 60;
    const totalMinutes = baseMinutes + Number(chosen?.extra_minutes || 0);

    setSelectedServices((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        name: chosen ? `${item.name} (${chosen.label})` : item.name,
        price: parsedPrice,
        category: item.category,
        hours: Math.max(0.5, Number((totalMinutes / 60).toFixed(2))),
      },
    ]);
    setExpandedItemId(null);
  };

  const handleAddCustomTimeService = () => {
    const finalPrice = Number(customServicePrice.replace(/\D/g, '')) || 0;
    if (finalPrice <= 0) return;

    setSelectedServices((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        name: customServiceName.trim() || 'Arreglo Especializado',
        price: finalPrice,
        category: 'Arreglo Especializado',
        hours: Number(customServiceHours) || 1,
      },
    ]);
    setCustomServiceName('');
    setCustomServicePrice('');
    setShowCustomTimeService(false);
  };

  const handleSelectConfeccionBase = (item: UnifiedCatalogItem) => {
    setSelectedConfeccionId(item.id);
    if (!garmentLabel.trim()) {
      setGarmentLabel(item.name.trim());
    }
    setConfeccionPrice(Number(item.price || 0).toLocaleString('es-CL'));
    const mins = Number(item.production_time_minutes || 0);
    setConfeccionHours(mins > 0 ? String(Math.round((mins / 60) * 10) / 10) : '8');
    setGarmentError(false);
  };

  const garmentSubtotal = useMemo(() => {
    if (workMode === 'confeccion') {
      return Number(confeccionPrice.replace(/\D/g, '')) || 0;
    }
    return selectedServices.reduce((sum, s) => sum + s.price, 0);
  }, [workMode, confeccionPrice, selectedServices]);

  const garmentTotalHours = useMemo(() => {
    if (workMode === 'confeccion') {
      return Number(confeccionHours) || 4;
    }
    const sum = selectedServices.reduce((acc, s) => acc + s.hours, 0);
    return Math.max(0.5, Number(sum.toFixed(2)));
  }, [workMode, confeccionHours, selectedServices]);

  const handleSaveGarmentToOrder = () => {
    const resolvedGarment = garmentLabel.trim() || (workMode === 'compostura' && garmentType !== 'Otro' ? garmentType : '');
    if (!resolvedGarment) {
      setGarmentError(true);
      return;
    }

    if (workMode === 'compostura' && selectedServices.length === 0) {
      return;
    }
    if (workMode === 'confeccion' && garmentSubtotal <= 0) {
      return;
    }

    const formattedServices =
      workMode === 'compostura'
        ? selectedServices.map((s) => `• ${s.name} ($${s.price.toLocaleString('es-CL')})`).join('\n')
        : `• Diseño y Confección a medida ($${garmentSubtotal.toLocaleString('es-CL')})`;

    const fullNotes = [formattedServices, garmentNote.trim() ? `Detalle: ${garmentNote.trim()}` : ''].filter(Boolean).join('\n');

    const newItem: CartItem = {
      id: editingCartIndex !== null ? cart[editingCartIndex].id : crypto.randomUUID(),
      name: resolvedGarment,
      price: garmentSubtotal,
      category: workMode === 'confeccion' ? 'Diseño y Confección' : 'Compostura',
      isCustom: workMode === 'confeccion' || selectedServices.some((s) => s.category === 'Arreglo Especializado'),
      details: {
        garment: resolvedGarment,
        workMode,
        services: workMode === 'compostura' ? selectedServices : [],
        rawNote: garmentNote.trim(),
        hours: garmentTotalHours,
        notes: fullNotes,
      },
    };

    if (editingCartIndex !== null) {
      updateCartItem(editingCartIndex, newItem);
    } else {
      addToCart(newItem);
    }
    setIsBuilderOpen(false);
  };

  const totalOrder = cart.reduce((sum, item) => sum + item.price, 0);
  const totalOrderHours = cart.reduce((sum, item) => sum + Number(item.details?.hours || 1), 0);

  return (
    <div className="max-w-4xl mx-auto space-y-5 animate-in fade-in slide-in-from-bottom-4 duration-500">
      {/* MOMENTO A: VISTA PRINCIPAL DE LA ORDEN */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-200 pb-3">
        <div>
          <h2 className="font-serif text-2xl text-zinc-900">Prendas de la Orden</h2>
          <p className="text-zinc-500 text-xs">Cada prenda ingresada genera su propia ficha y QR de taller con todos sus servicios.</p>
        </div>
        <Button
          type="button"
          onClick={() => openNewGarmentBuilder('compostura')}
          className="bg-zinc-900 hover:bg-zinc-800 text-white h-9 text-xs sm:text-sm self-start sm:self-auto"
        >
          <Plus className="w-4 h-4 mr-1.5" />
          Ingresar Prenda
        </Button>
      </div>

      {/* Lista de Prendas o Estado Vacío */}
      {cart.length === 0 ? (
        <div className="bg-white border border-dashed border-zinc-300 rounded-2xl p-8 sm:p-12 text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-zinc-100 text-zinc-500 flex items-center justify-center mx-auto">
            <Shirt className="w-6 h-6" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h3 className="text-base font-semibold text-zinc-900">Aún no hay prendas en esta orden</h3>
            <p className="text-xs text-zinc-500">
              Ingresa la primera prenda del cliente para asignarle sus arreglos o confección a medida.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
            <Button
              type="button"
              onClick={() => openNewGarmentBuilder('compostura')}
              className="bg-zinc-900 hover:bg-zinc-800 text-white text-xs sm:text-sm h-10 px-4"
            >
              <Scissors className="w-4 h-4 mr-2" />
              Ingresar Compostura / Arreglo
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => openNewGarmentBuilder('confeccion')}
              className="text-xs sm:text-sm h-10 px-4 border-zinc-300"
            >
              <Sparkles className="w-4 h-4 mr-2 text-emerald-600" />
              Ingresar Diseño y Confección
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {cart.map((item, idx) => {
            const services: GarmentServiceLine[] = Array.isArray(item.details?.services) ? item.details.services : [];
            const isConfeccion = item.details?.workMode === 'confeccion' || item.category === 'Diseño y Confección';

            return (
              <div
                key={item.id}
                className="bg-white border border-zinc-200 rounded-xl overflow-hidden shadow-xs hover:border-zinc-300 transition-colors"
              >
                {/* Cabecera de la prenda */}
                <div className="flex items-center justify-between gap-3 px-4 py-3 bg-zinc-50/80 border-b border-zinc-100">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-zinc-900 text-white flex items-center justify-center shrink-0">
                      {isConfeccion ? <Sparkles className="w-4 h-4 text-emerald-300" /> : <Shirt className="w-4 h-4" />}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="text-sm font-bold text-zinc-900 truncate">{item.name}</h4>
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                            isConfeccion ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-zinc-200/70 text-zinc-700'
                          }`}
                        >
                          {item.category}
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-500 flex items-center gap-1 mt-0.5">
                        <Clock className="w-3 h-3" />
                        <span>{item.details?.hours || 1}h estimadas de taller</span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-sm sm:text-base font-bold text-zinc-900 tabular-nums">
                      ${item.price.toLocaleString('es-CL')}
                    </span>
                    <button
                      type="button"
                      onClick={() => openEditGarmentBuilder(item, idx)}
                      title="Editar prenda y servicios"
                      className="w-8 h-8 rounded-lg bg-white border border-zinc-200 flex items-center justify-center text-zinc-500 hover:text-zinc-900 hover:border-zinc-300 transition-colors"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeFromCart(idx)}
                      title="Quitar prenda"
                      className="w-8 h-8 rounded-lg bg-white border border-zinc-200 flex items-center justify-center text-zinc-400 hover:text-red-600 hover:border-red-200 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Desglose de servicios dentro de la prenda */}
                <div className="px-4 py-2.5 space-y-1.5">
                  {services.length > 0 ? (
                    services.map((srv) => (
                      <div key={srv.id} className="flex items-center justify-between text-xs text-zinc-700">
                        <span className="truncate pr-2">• {srv.name}</span>
                        <span className="font-medium text-zinc-900 tabular-nums shrink-0">
                          ${srv.price.toLocaleString('es-CL')}
                        </span>
                      </div>
                    ))
                  ) : (
                    item.details?.notes && (
                      <p className="text-xs text-zinc-600 whitespace-pre-line">{item.details.notes}</p>
                    )
                  )}
                  {services.length > 0 && item.details?.rawNote && (
                    <p className="text-[11px] text-zinc-500 italic pt-1 border-t border-zinc-100">
                      Detalle: {item.details.rawNote}
                    </p>
                  )}
                </div>
              </div>
            );
          })}

          <button
            type="button"
            onClick={() => openNewGarmentBuilder('compostura')}
            className="w-full py-2.5 border border-dashed border-zinc-300 rounded-xl text-xs font-semibold text-zinc-600 hover:text-zinc-900 hover:border-zinc-400 hover:bg-zinc-50 transition-all flex items-center justify-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            Ingresar otra prenda a esta orden
          </button>
        </div>
      )}

      {/* Opciones Alta Costura + Totales y Navegación */}
      <div className="bg-white border border-zinc-200 rounded-xl p-4 space-y-3 shadow-xs">
        {cart.some((i) => i.isCustom || i.category?.toLowerCase().includes('alta costura') || i.category?.toLowerCase().includes('confección')) && (
          <div className="p-3 rounded-lg border border-rose-200 bg-rose-50/60 space-y-2.5">
            <label className="flex items-center justify-between cursor-pointer select-none">
              <span className="text-xs font-bold text-rose-900 flex items-center gap-1.5">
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
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <div>
                  <span className="block text-[10px] uppercase font-bold text-rose-700 mb-1">Tipo de Evento</span>
                  <select
                    value={bridalConfig.projectType}
                    onChange={(e) => setBridalConfig({ ...bridalConfig, projectType: e.target.value })}
                    className="w-full text-xs bg-white border border-rose-200 rounded px-2.5 py-1.5 outline-none"
                  >
                    <option value="novia">Novia</option>
                    <option value="madrina">Madrina</option>
                    <option value="graduacion">Graduación</option>
                  </select>
                </div>
                <div>
                  <span className="block text-[10px] uppercase font-bold text-rose-700 mb-1">Fecha Evento *</span>
                  <input
                    type="date"
                    value={bridalConfig.eventDate}
                    onChange={(e) => setBridalConfig({ ...bridalConfig, eventDate: e.target.value })}
                    className="w-full text-xs bg-white border border-rose-200 rounded px-2.5 py-1.5 outline-none"
                  />
                </div>
              </div>
            )}
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-baseline gap-4">
            <div>
              <span className="text-xs text-zinc-500 block">Total Orden ({cart.length} {cart.length === 1 ? 'prenda' : 'prendas'})</span>
              <span className="text-xl font-bold text-zinc-900 tabular-nums">${totalOrder.toLocaleString('es-CL')}</span>
            </div>
            {cart.length > 0 && (
              <span className="text-xs text-zinc-500 flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" />
                {Number(totalOrderHours.toFixed(1))}h taller
              </span>
            )}
          </div>

          <div className="flex gap-2">
            <Button variant="outline" className="px-3 h-10" onClick={() => setCurrentStep(1)}>
              <ArrowLeft className="w-4 h-4 mr-1.5" />
              Cliente
            </Button>
            <Button
              className="flex-1 sm:flex-none px-6 h-10 bg-zinc-900 hover:bg-zinc-800 text-white text-sm"
              onClick={() => setCurrentStep(3)}
              disabled={cart.length === 0}
            >
              Continuar a Producción
              <ArrowRight className="w-4 h-4 ml-2" />
            </Button>
          </div>
        </div>
      </div>

      {/* MOMENTO B: CONFIGURADOR ENFOCADO DE 1 PRENDA (MODAL RESPONSIVE) */}
      {isBuilderOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-3xl sm:rounded-2xl rounded-t-2xl max-h-[94vh] flex flex-col shadow-2xl overflow-hidden animate-in fade-in slide-in-from-bottom-4 duration-200">
            {/* Top Bar del Configurador */}
            <div className="px-4 py-3 border-b border-zinc-200 bg-zinc-50 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-3">
                <h3 className="font-semibold text-sm sm:text-base text-zinc-900">
                  {editingCartIndex !== null ? 'Editar Prenda' : 'Ingresar Prenda'}
                </h3>
                <div className="inline-flex p-0.5 bg-zinc-200/80 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setWorkMode('compostura')}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all ${
                      workMode === 'compostura' ? 'bg-white text-zinc-900 shadow-xs' : 'text-zinc-600'
                    }`}
                  >
                    Compostura
                  </button>
                  <button
                    type="button"
                    onClick={() => setWorkMode('confeccion')}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all ${
                      workMode === 'confeccion' ? 'bg-white text-zinc-900 shadow-xs' : 'text-zinc-600'
                    }`}
                  >
                    Diseño y Confección
                  </button>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsBuilderOpen(false)}
                className="w-8 h-8 rounded-lg hover:bg-zinc-200/70 flex items-center justify-center text-zinc-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Contenido Scrolleable del Configurador */}
            <div className="flex-1 overflow-y-auto custom-scrollbar p-4 space-y-4">
              {workMode === 'compostura' ? (
                <>
                  {/* 1. Identificar la Prenda */}
                  <div className={`space-y-2.5 p-3 rounded-xl border ${garmentError ? 'border-red-400 bg-red-50/40' : 'border-zinc-200 bg-zinc-50/50'}`}>
                    <div className="flex flex-wrap gap-1.5">
                      {GARMENT_PRESETS.map((p) => (
                        <button
                          key={p.label}
                          type="button"
                          onClick={() => handleSelectGarmentPreset(p)}
                          className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                            garmentType === p.label ? 'bg-zinc-900 text-white' : 'bg-white border border-zinc-200 text-zinc-600 hover:bg-zinc-100'
                          }`}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-medium text-zinc-600 mb-1">Prenda / Color / Marca *</label>
                        <input
                          type="text"
                          value={garmentLabel}
                          onChange={(e) => {
                            setGarmentLabel(e.target.value);
                            setGarmentError(false);
                          }}
                          placeholder={`Ej: ${garmentType === 'Jeans' ? 'Jeans Calvin Klein azul' : `${garmentType} negro`}`}
                          className="w-full px-3 py-1.5 bg-white border border-zinc-200 rounded-lg text-sm focus:border-zinc-900 outline-none"
                        />
                        {garmentError && (
                          <p className="text-[11px] text-red-600 mt-1 font-medium">Ingresa el nombre de la prenda.</p>
                        )}
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-zinc-600 mb-1">Detalle para costurera (opcional)</label>
                        <input
                          type="text"
                          value={garmentNote}
                          onChange={(e) => setGarmentNote(e.target.value)}
                          placeholder="Ej: Subir 3 cm, mantener ruedo..."
                          className="w-full px-3 py-1.5 bg-white border border-zinc-200 rounded-lg text-sm focus:border-zinc-900 outline-none"
                        />
                      </div>
                    </div>
                  </div>

                  {/* 2. Servicios para esta prenda */}
                  <div className="border border-zinc-200 rounded-xl overflow-hidden">
                    <div className="px-3 py-2.5 bg-zinc-50 border-b border-zinc-200 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-zinc-800">Selecciona uno o más servicios para esta prenda</span>
                        <button
                          type="button"
                          onClick={() => setShowCustomTimeService(!showCustomTimeService)}
                          className="text-[11px] font-medium text-zinc-700 bg-white border border-zinc-200 px-2.5 py-1 rounded-md hover:bg-zinc-100 flex items-center gap-1"
                        >
                          <Plus className="w-3 h-3" />
                          Servicio fuera de lista (por tiempo)
                        </button>
                      </div>

                      {!showCustomTimeService && (
                        <div className="space-y-1.5">
                          <div className="relative">
                            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400 w-3.5 h-3.5" />
                            <input
                              type="text"
                              value={searchTerm}
                              onChange={(e) => setSearchTerm(e.target.value)}
                              placeholder="Buscar arreglo (basta, cierre, cintura, mangas)..."
                              className="w-full pl-8 pr-8 py-1.5 bg-white border border-zinc-200 rounded-lg text-xs sm:text-sm outline-none focus:border-zinc-900"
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
                              className={`px-2 py-0.5 rounded text-[11px] font-medium whitespace-nowrap ${
                                selectedCategory === '' ? 'bg-zinc-900 text-white' : 'bg-white border border-zinc-200 text-zinc-600'
                              }`}
                            >
                              Todos
                            </button>
                            {categories.map((cat) => (
                              <button
                                key={cat}
                                onClick={() => setSelectedCategory(cat)}
                                className={`px-2 py-0.5 rounded text-[11px] font-medium whitespace-nowrap ${
                                  selectedCategory === cat ? 'bg-zinc-900 text-white' : 'bg-white border border-zinc-200 text-zinc-600'
                                }`}
                              >
                                {cat}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    {showCustomTimeService ? (
                      <div className="p-3.5 space-y-3 bg-white">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <div className="sm:col-span-2">
                            <label className="block text-[11px] font-medium text-zinc-600 mb-1">Nombre del arreglo</label>
                            <input
                              type="text"
                              value={customServiceName}
                              onChange={(e) => setCustomServiceName(e.target.value)}
                              placeholder="Ej: Reconstrucción de bolsillo"
                              className="w-full px-3 py-1.5 bg-zinc-50 border border-zinc-200 rounded-lg text-sm outline-none focus:bg-white focus:border-zinc-900"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-zinc-600 mb-1">Horas taller</label>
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
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-xs text-zinc-500 flex items-center gap-2">
                            <span>
                              Sugerido ({customServiceHours || 0}h):{' '}
                              <strong className="text-emerald-700">${suggestedComposturaPrice.toLocaleString('es-CL')}</strong>
                            </span>
                            <button
                              type="button"
                              onClick={() => setCustomServicePrice(suggestedComposturaPrice.toLocaleString('es-CL'))}
                              className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-medium"
                            >
                              Usar
                            </button>
                          </div>
                          <div className="flex items-center gap-2">
                            <div className="relative w-28">
                              <span className="absolute left-2 top-1/2 -translate-y-1/2 text-xs text-zinc-500">$</span>
                              <input
                                type="text"
                                value={customServicePrice}
                                onChange={(e) => handlePriceChange(e.target.value, setCustomServicePrice)}
                                placeholder="0"
                                className="w-full pl-5 pr-2 py-1.5 bg-white border border-zinc-300 rounded-lg text-xs font-bold outline-none"
                              />
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              className="bg-zinc-900 text-white h-8 text-xs"
                              onClick={handleAddCustomTimeService}
                              disabled={!customServicePrice || Number(customServicePrice.replace(/\./g, '')) <= 0}
                            >
                              Agregar a prenda
                            </Button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="divide-y divide-zinc-100 max-h-[240px] overflow-y-auto custom-scrollbar">
                        {isLoading ? (
                          <div className="py-8 text-center text-zinc-400 text-xs">Cargando catálogo...</div>
                        ) : filteredCompostura.length === 0 ? (
                          <div className="py-8 text-center text-zinc-400 text-xs">Sin resultados.</div>
                        ) : (
                          filteredCompostura.map((item) => {
                            const hasRangeOrVariants =
                              (item.variants && item.variants.length > 0) ||
                              (item.price_max != null && item.price_max > item.price);
                            const isExpanded = expandedItemId === item.id;
                            const priceLabel = formatCatalogPrice(item);

                            const minP = Number(item.price || 0);
                            const maxVariantP = item.variants?.length ? Math.max(...item.variants.map((v) => v.price)) : minP;
                            const maxP = Math.max(Number(item.price_max || 0), maxVariantP, minP);
                            const numericSelectedPrice = Number(customVariantPrice.replace(/\D/g, '')) || minP;

                            return (
                              <div key={item.id} className={isExpanded ? 'bg-zinc-50/80' : 'hover:bg-zinc-50/50'}>
                                <div className="flex items-center justify-between gap-2 px-3 py-2">
                                  <div className="min-w-0 flex-1">
                                    <p className="text-xs sm:text-sm font-medium text-zinc-900 truncate">{item.name}</p>
                                    {item.description && (
                                      <p className="text-[11px] text-zinc-400 truncate">{item.description}</p>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-2 shrink-0">
                                    <span className="text-xs font-semibold text-zinc-900 tabular-nums whitespace-nowrap">
                                      {priceLabel}
                                    </span>
                                    {hasRangeOrVariants ? (
                                      <button
                                        type="button"
                                        onClick={() => handleRowAction(item)}
                                        className={`px-2 py-1 rounded text-[11px] font-medium flex items-center gap-1 ${
                                          isExpanded ? 'bg-zinc-900 text-white' : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
                                        }`}
                                      >
                                        <span>Elegir</span>
                                        {isExpanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => handleRowAction(item)}
                                        className="w-7 h-7 rounded bg-zinc-100 text-zinc-700 flex items-center justify-center hover:bg-zinc-900 hover:text-white transition-colors"
                                      >
                                        <Plus className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>
                                </div>

                                {isExpanded && hasRangeOrVariants && (
                                  <div className="px-3 pb-3 pt-2 border-t border-zinc-200/70 bg-white space-y-2.5">
                                    {item.variants && item.variants.length > 0 && (
                                      <div className="flex flex-wrap gap-1.5">
                                        {item.variants.map((variant, idx) => {
                                          const active = selectedVariantIdx === idx && numericSelectedPrice === variant.price;
                                          return (
                                            <button
                                              key={variant.label}
                                              type="button"
                                              onClick={() => handleSelectVariant(variant, idx)}
                                              className={`px-2.5 py-1 rounded-lg text-[11px] border flex items-center gap-1.5 ${
                                                active
                                                  ? 'border-zinc-900 bg-zinc-900 text-white font-medium'
                                                  : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300'
                                              }`}
                                            >
                                              {active && <Check className="w-3 h-3 text-emerald-400" />}
                                              <span>{variant.label}</span>
                                              <span className="font-semibold">${variant.price.toLocaleString('es-CL')}</span>
                                            </button>
                                          );
                                        })}
                                      </div>
                                    )}

                                    {maxP > minP && (
                                      <div className="bg-zinc-50 border border-zinc-200 rounded-lg p-2 space-y-1">
                                        <div className="flex justify-between text-[11px]">
                                          <span className="text-zinc-500">Desliza entre mínimo y máximo:</span>
                                          <span className="font-bold text-zinc-900 tabular-nums">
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

                                    <div className="flex items-center justify-between gap-2">
                                      <div className="relative w-28">
                                        <span className="absolute left-2 top-1/2 -translate-y-1/2 text-xs text-zinc-400">$</span>
                                        <input
                                          type="text"
                                          value={customVariantPrice}
                                          onChange={(e) => handlePriceChange(e.target.value, setCustomVariantPrice)}
                                          className="w-full pl-5 pr-2 py-1 bg-white border border-zinc-300 rounded-md text-xs font-bold outline-none"
                                        />
                                      </div>
                                      <Button
                                        type="button"
                                        size="sm"
                                        className="h-7 text-xs bg-zinc-900 hover:bg-zinc-800 text-white"
                                        onClick={() => handleAddVariantService(item)}
                                      >
                                        Agregar a prenda
                                      </Button>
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

                  {/* Servicios ya seleccionados para esta prenda */}
                  {selectedServices.length > 0 && (
                    <div className="bg-emerald-50/60 border border-emerald-200 rounded-xl p-3 space-y-2">
                      <p className="text-[11px] font-bold text-emerald-900 uppercase tracking-wide">
                        Servicios en esta prenda ({selectedServices.length})
                      </p>
                      <div className="space-y-1">
                        {selectedServices.map((srv) => (
                          <div key={srv.id} className="flex items-center justify-between gap-2 bg-white px-2.5 py-1.5 rounded-lg border border-emerald-100 text-xs">
                            <span className="truncate font-medium text-zinc-900">{srv.name}</span>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="font-semibold text-emerald-700 tabular-nums">${srv.price.toLocaleString('es-CL')}</span>
                              <button
                                type="button"
                                onClick={() => setSelectedServices((prev) => prev.filter((s) => s.id !== srv.id))}
                                className="text-zinc-400 hover:text-red-600"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              ) : (
                /* DISEÑO Y CONFECCIÓN DENTRO DEL CONFIGURADOR */
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-zinc-700">Opciones base de confección</span>
                    <Button
                      type="button"
                      size="sm"
                      className="h-7 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                      onClick={() => setIsHcModalOpen(true)}
                    >
                      <Sparkles className="w-3.5 h-3.5 mr-1" />
                      Calculadora Alta Costura
                    </Button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[190px] overflow-y-auto custom-scrollbar">
                    {confeccionCatalog.map((item) => {
                      const active = selectedConfeccionId === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleSelectConfeccionBase(item)}
                          className={`p-2.5 rounded-lg border text-left transition-all flex items-center justify-between gap-2 ${
                            active ? 'border-zinc-900 bg-zinc-900 text-white' : 'border-zinc-200 bg-zinc-50 hover:bg-white'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold truncate">{item.name}</p>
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

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-zinc-100">
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-medium text-zinc-600 mb-1">Prenda / Diseño a confeccionar *</label>
                      <input
                        type="text"
                        value={garmentLabel}
                        onChange={(e) => {
                          setGarmentLabel(e.target.value);
                          setGarmentError(false);
                        }}
                        placeholder="Ej: Vestido Fiesta gasa verde"
                        className="w-full px-3 py-1.5 bg-zinc-50 border border-zinc-200 rounded-lg text-sm focus:bg-white focus:border-zinc-900 outline-none"
                      />
                      {garmentError && (
                        <p className="text-[11px] text-red-600 mt-1 font-medium">Ingresa el nombre del diseño o prenda.</p>
                      )}
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-zinc-600 mb-1">Horas de taller</label>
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
                      value={garmentNote}
                      onChange={(e) => setGarmentNote(e.target.value)}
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
                        className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-medium"
                      >
                        Usar
                      </button>
                    </div>
                    <div className="relative w-36">
                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-zinc-500">$</span>
                      <input
                        type="text"
                        value={confeccionPrice}
                        onChange={(e) => handlePriceChange(e.target.value, setConfeccionPrice)}
                        placeholder="Valor $"
                        className="w-full pl-6 pr-2.5 py-1.5 bg-white border border-emerald-300 rounded-lg text-sm font-bold outline-none"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Footer fijo del Configurador */}
            <div className="px-4 py-3 border-t border-zinc-200 bg-zinc-50 flex items-center justify-between gap-3 shrink-0">
              <div>
                <span className="text-[11px] text-zinc-500 block">
                  Subtotal prenda · {garmentTotalHours}h
                </span>
                <span className="text-base font-bold text-zinc-900 tabular-nums">
                  ${garmentSubtotal.toLocaleString('es-CL')}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Button type="button" variant="ghost" size="sm" onClick={() => setIsBuilderOpen(false)}>
                  Cancelar
                </Button>
                <Button
                  type="button"
                  size="sm"
                  className="bg-zinc-900 hover:bg-zinc-800 text-white px-4 h-9"
                  onClick={handleSaveGarmentToOrder}
                  disabled={
                    (workMode === 'compostura' && selectedServices.length === 0) ||
                    (workMode === 'confeccion' && garmentSubtotal <= 0)
                  }
                >
                  {editingCartIndex !== null ? 'Actualizar Prenda' : 'Guardar Prenda en Orden'}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      <HauteCoutureModal
        isOpen={isHcModalOpen}
        onClose={() => setIsHcModalOpen(false)}
        onAddToCart={(hcItem) => {
          addToCart(hcItem);
          setIsBuilderOpen(false);
        }}
      />
    </div>
  );
}
