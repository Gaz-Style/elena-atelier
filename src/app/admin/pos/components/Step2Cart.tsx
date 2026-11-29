'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { usePOS, CartItem } from './POSContext';
import { getCatalog } from '@/app/admin/catalog/actions';
import {
  ShoppingBag,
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
  MessageSquarePlus,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { HauteCoutureModal } from './HauteCoutureModal';
import { formatCatalogPrice } from '@/lib/catalog/catalog-enrichment';
import type { CatalogVariant, UnifiedCatalogItem } from '@/lib/catalog/types';

type WorkMode = 'compostura' | 'confeccion';

interface GarmentServiceLine {
  id: string;
  catalogItemId?: string;
  name: string;
  price: number;
  category: string;
  hours: number;
  note?: string;
}

const QUICK_GARMENT_HINTS = [
  { label: 'Pantalón', key: 'pantalon' },
  { label: 'Jeans', key: 'jeans' },
  { label: 'Chaqueta', key: 'chaqueta' },
  { label: 'Vestido', key: 'vestido' },
  { label: 'Camisa', key: 'camisa' },
  { label: 'Abrigo', key: 'abrigo' },
];

const RELEVANT_CATEGORIES_BY_GARMENT: Record<string, string[]> = {
  pantalon: ['Pantalones', 'Bastas', 'Ajustes', 'Parches', 'Sastrería'],
  jeans: ['Jeans & Denim', 'Bastas', 'Ajustes', 'Parches'],
  chaqueta: ['Chaquetas & Blazers', 'Sastrería', 'Ajustes'],
  vestido: ['Vestidos & Gala', 'Bastas', 'Ajustes'],
  camisa: ['Camisas & Blusas', 'Ajustes'],
  abrigo: ['Abrigos & Cuero', 'Bastas', 'Ajustes'],
};

// Palabras de OTRAS prendas que nunca deben aparecer cuando ya elegiste una prenda específica
const EXCLUDED_KEYWORDS_BY_GARMENT: Record<string, RegExp> = {
  pantalon: /abrigo|chaquet|blazer|saco|vestido|novia|gala|fiesta|falda|camisa|blusa|cortina|cuero|parka|pluma|manga|hombro|busto|escote|cors[eé]|sisa|cuello/i,
  jeans: /abrigo|chaquet|blazer|saco|vestido|novia|gala|fiesta|falda|camisa|blusa|cortina|cuero|parka|pluma|manga|hombro|busto|escote|cors[eé]|sisa|cuello|vestir/i,
  chaqueta: /pantal[oó]n|jean|denim|vestido|novia|gala|falda|cortina|tiro|entrepierna|busto|escote|cors[eé]|pretina/i,
  vestido: /pantal[oó]n|jean|denim|abrigo|parka|pluma|cuero|chaquet|blazer|saco|camisa|cortina|tiro|entrepierna|valenciana/i,
  camisa: /pantal[oó]n|jean|denim|abrigo|parka|pluma|cuero|vestido|novia|gala|falda|cortina|tiro|entrepierna|pretina|valenciana/i,
  abrigo: /pantal[oó]n|jean|denim|vestido|novia|gala|falda|camisa|blusa|cortina|tiro|entrepierna|pretina|valenciana|busto|escote/i,
};

const detectGarmentKey = (name: string): string | null => {
  const n = name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (!n.trim()) return null;
  if (/jean|denim|mezclilla/.test(n)) return 'jeans';
  if (/pantalon|chino|jogger|buzo|short/.test(n)) return 'pantalon';
  if (/chaqueta|blazer|saco|traje|americana/.test(n)) return 'chaqueta';
  if (/vestido|gala|fiesta|novia|madrina|falda/.test(n)) return 'vestido';
  if (/camisa|blusa|polera|top/.test(n)) return 'camisa';
  if (/abrigo|parka|chaqueton|cuero|gabardina|cortaviento/.test(n)) return 'abrigo';
  return null;
};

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
  const garmentInputRef = useRef<HTMLInputElement>(null);

  // Modo único arriba (sin duplicación)
  const [workMode, setWorkMode] = useState<WorkMode>('compostura');
  const [editingCartIndex, setEditingCartIndex] = useState<number | null>(null);

  // Prenda activa en construcción (1 solo campo principal)
  const [garmentName, setGarmentName] = useState('');
  const [isGarmentLocked, setIsGarmentLocked] = useState(false);
  const [garmentError, setGarmentError] = useState(false);
  const [selectedServices, setSelectedServices] = useState<GarmentServiceLine[]>([]);
  const [openNoteId, setOpenNoteId] = useState<string | null>(null);

  // Catálogo Compostura
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [showAllCategories, setShowAllCategories] = useState(false);
  const [aiMatchedIds, setAiMatchedIds] = useState<string[] | null>(null);
  const [aiLabel, setAiLabel] = useState<string | null>(null);
  const [isAiFiltering, setIsAiFiltering] = useState(false);
  const [expandedItemId, setExpandedItemId] = useState<string | null>(null);
  const [selectedVariantIdx, setSelectedVariantIdx] = useState(0);
  const [customVariantPrice, setCustomVariantPrice] = useState('');

  // Servicio por tiempo (fuera de lista)
  const [showTimeForm, setShowTimeForm] = useState(false);
  const [timeServiceName, setTimeServiceName] = useState('');
  const [timeServiceHours, setTimeServiceHours] = useState('1.5');
  const [timeServicePrice, setTimeServicePrice] = useState('');

  // Diseño y Confección
  const [selectedConfeccionId, setSelectedConfeccionId] = useState('');
  const [confeccionPrice, setConfeccionPrice] = useState('');
  const [confeccionHours, setConfeccionHours] = useState('8');
  const [confeccionNote, setConfeccionNote] = useState('');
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
    () => calcSuggestedPrice(timeServiceHours),
    [timeServiceHours, hourlyRate, marginPercentage]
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

  const detectedGarmentKey = useMemo(() => detectGarmentKey(garmentName), [garmentName]);

  // Si la prenda no coincide con las palabras clave instantáneas (ej. "Enterito lino", "Smoking", "Cortina"), consultar a Gemini
  useEffect(() => {
    const clean = garmentName.trim();
    if (workMode !== 'compostura' || clean.length < 4 || detectedGarmentKey || composturaCatalog.length === 0) {
      setAiMatchedIds(null);
      setAiLabel(null);
      setIsAiFiltering(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setIsAiFiltering(true);
      try {
        const res = await fetch('/api/pos/suggest-services', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            garmentName: clean,
            catalogItems: composturaCatalog.map((c) => ({
              id: c.id,
              name: c.name,
              category: c.category,
            })),
          }),
        });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.matchedIds) && data.matchedIds.length > 0) {
            setAiMatchedIds(data.matchedIds);
            setAiLabel(data.label || clean);
          } else {
            setAiMatchedIds(null);
            setAiLabel(null);
          }
        }
      } catch {
        // Ignorar abortos de escritura rápida
      } finally {
        setIsAiFiltering(false);
      }
    }, 550);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [garmentName, workMode, detectedGarmentKey, composturaCatalog]);

  const hasSmartFilter = Boolean(detectedGarmentKey || (aiMatchedIds && aiMatchedIds.length > 0));

  const contextComposturaCatalog = useMemo(() => {
    if (showAllCategories) return composturaCatalog;
    if (detectedGarmentKey) {
      const allowed = new Set(RELEVANT_CATEGORIES_BY_GARMENT[detectedGarmentKey] || []);
      const excludedRegex = EXCLUDED_KEYWORDS_BY_GARMENT[detectedGarmentKey];
      return composturaCatalog.filter((c) => {
        if (!allowed.has(c.category.trim())) return false;
        if (excludedRegex && excludedRegex.test(`${c.name} ${c.description || ''}`)) return false;
        return true;
      });
    }
    if (aiMatchedIds && aiMatchedIds.length > 0) {
      const allowedIds = new Set(aiMatchedIds);
      return composturaCatalog.filter((c) => allowedIds.has(c.id));
    }
    return composturaCatalog;
  }, [composturaCatalog, detectedGarmentKey, aiMatchedIds, showAllCategories]);

  const categories = useMemo(
    () => Array.from(new Set(contextComposturaCatalog.map((c) => c.category.trim()))).sort(),
    [contextComposturaCatalog]
  );

  useEffect(() => {
    if (selectedCategory && !categories.includes(selectedCategory)) {
      setSelectedCategory('');
    }
  }, [categories, selectedCategory]);

  const filteredCompostura = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();
    return contextComposturaCatalog.filter((item) => {
      const matchesSearch =
        !q ||
        item.name.toLowerCase().includes(q) ||
        (item.description || '').toLowerCase().includes(q);
      const matchesCategory = selectedCategory ? item.category.trim() === selectedCategory : true;
      return matchesSearch && matchesCategory;
    });
  }, [contextComposturaCatalog, searchTerm, selectedCategory]);

  const handlePriceChange = (val: string, setter: (v: string) => void) => {
    const digitsOnly = val.replace(/\D/g, '');
    if (!digitsOnly) {
      setter('');
      return;
    }
    setter(parseInt(digitsOnly, 10).toLocaleString('es-CL'));
  };

  const resetBuilder = (keepMode = true) => {
    setEditingCartIndex(null);
    if (!keepMode) setWorkMode('compostura');
    setGarmentName('');
    setIsGarmentLocked(false);
    setGarmentError(false);
    setSelectedServices([]);
    setOpenNoteId(null);
    setSearchTerm('');
    setSelectedCategory('');
    setShowAllCategories(false);
    setExpandedItemId(null);
    setShowTimeForm(false);
    setTimeServiceName('');
    setTimeServicePrice('');
    setTimeServiceHours('1.5');
    setSelectedConfeccionId('');
    setConfeccionPrice('');
    setConfeccionHours('8');
    setConfeccionNote('');
  };

  const handleQuickHint = (hint: { label: string; key: string }) => {
    if (!garmentName.trim()) {
      setGarmentName(`${hint.label} `);
    }
    setGarmentError(false);
    setShowAllCategories(false);
    setSelectedCategory('');
    garmentInputRef.current?.focus();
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

    if (garmentName.trim()) {
      setIsGarmentLocked(true);
    }

    setSelectedServices((prev) => {
      const alreadySelected = prev.some((s) => s.catalogItemId === item.id);
      if (alreadySelected) {
        return prev.filter((s) => s.catalogItemId !== item.id);
      }
      return [
        ...prev,
        {
          id: crypto.randomUUID(),
          catalogItemId: item.id,
          name: item.name,
          price: item.price,
          category: item.category,
          hours: calculatedHours,
        },
      ];
    });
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
        catalogItemId: item.id,
        name: chosen ? `${item.name} (${chosen.label})` : item.name,
        price: parsedPrice,
        category: item.category,
        hours: Math.max(0.5, Number((totalMinutes / 60).toFixed(2))),
      },
    ]);
    setExpandedItemId(null);
  };

  const handleAddTimeService = () => {
    const finalPrice = Number(timeServicePrice.replace(/\D/g, '')) || 0;
    if (finalPrice <= 0) return;

    setSelectedServices((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        name: timeServiceName.trim() || 'Arreglo Especializado',
        price: finalPrice,
        category: 'Arreglo Especializado',
        hours: Number(timeServiceHours) || 1,
      },
    ]);
    setTimeServiceName('');
    setTimeServicePrice('');
    setShowTimeForm(false);
  };

  const updateServiceNote = (srvId: string, note: string) => {
    setSelectedServices((prev) => prev.map((s) => (s.id === srvId ? { ...s, note } : s)));
  };

  const handleSelectConfeccionBase = (item: UnifiedCatalogItem) => {
    setSelectedConfeccionId(item.id);
    if (!garmentName.trim()) {
      setGarmentName(item.name.trim());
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

  const handleSaveGarment = () => {
    const cleanGarment = garmentName.trim();
    if (!cleanGarment) {
      setGarmentError(true);
      garmentInputRef.current?.focus();
      return;
    }
    if (workMode === 'compostura' && selectedServices.length === 0) return;
    if (workMode === 'confeccion' && garmentSubtotal <= 0) return;

    const formattedNotes =
      workMode === 'compostura'
        ? selectedServices
            .map((s) => `• ${s.name}${s.note?.trim() ? ` — Nota: ${s.note.trim()}` : ''} ($${s.price.toLocaleString('es-CL')})`)
            .join('\n')
        : [
            `• Diseño y Confección a medida ($${garmentSubtotal.toLocaleString('es-CL')})`,
            confeccionNote.trim() ? `Detalle: ${confeccionNote.trim()}` : '',
          ]
            .filter(Boolean)
            .join('\n');

    const newItem: CartItem = {
      id: editingCartIndex !== null ? cart[editingCartIndex].id : crypto.randomUUID(),
      name: cleanGarment,
      price: garmentSubtotal,
      category: workMode === 'confeccion' ? 'Diseño y Confección' : 'Compostura',
      isCustom: workMode === 'confeccion' || selectedServices.some((s) => s.category === 'Arreglo Especializado'),
      details: {
        garment: cleanGarment,
        workMode,
        services: workMode === 'compostura' ? selectedServices : [],
        rawNote: workMode === 'confeccion' ? confeccionNote.trim() : '',
        hours: garmentTotalHours,
        notes: formattedNotes,
      },
    };

    if (editingCartIndex !== null) {
      updateCartItem(editingCartIndex, newItem);
    } else {
      addToCart(newItem);
    }
    resetBuilder(true);
  };

  const handleEditCartItem = (item: CartItem, idx: number) => {
    const mode: WorkMode =
      item.details?.workMode === 'confeccion' || item.category === 'Diseño y Confección' ? 'confeccion' : 'compostura';
    setEditingCartIndex(idx);
    setWorkMode(mode);
    setGarmentName(item.details?.garment || item.name);
    setGarmentError(false);

    if (mode === 'compostura') {
      if (Array.isArray(item.details?.services) && item.details.services.length > 0) {
        setSelectedServices(item.details.services);
      } else {
        setSelectedServices([
          {
            id: crypto.randomUUID(),
            name: item.name,
            price: item.price,
            category: item.category,
            hours: item.details?.hours || 1,
          },
        ]);
      }
    } else {
      setConfeccionPrice(Number(item.price || 0).toLocaleString('es-CL'));
      setConfeccionHours(String(item.details?.hours || 8));
      setConfeccionNote(item.details?.rawNote || '');
    }
  };

  const hasCartItems = cart.length > 0;
  const totalOrder = cart.reduce((sum, item) => sum + item.price, 0);
  const totalOrderHours = cart.reduce((sum, item) => sum + Number(item.details?.hours || 1), 0);

  return (
    <div className={`${hasCartItems ? 'max-w-6xl' : 'max-w-3xl'} mx-auto space-y-3 animate-in fade-in duration-300 ${selectedServices.length > 0 && workMode === 'compostura' ? 'pb-60 lg:pb-6' : 'pb-20 lg:pb-6'}`}>
      {/* Selector único de tipo de trabajo (compacto) */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
        <div className="inline-flex p-1 bg-zinc-100 rounded-lg border border-zinc-200">
          <button
            type="button"
            onClick={() => {
              setWorkMode('compostura');
              setExpandedItemId(null);
            }}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-all ${
              workMode === 'compostura' ? 'bg-zinc-900 text-white shadow-xs' : 'text-zinc-600 hover:text-zinc-900'
            }`}
          >
            <Scissors className="w-3.5 h-3.5" />
            <span>Compostura / Arreglo</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setWorkMode('confeccion');
              setExpandedItemId(null);
            }}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-all ${
              workMode === 'confeccion' ? 'bg-zinc-900 text-white shadow-xs' : 'text-zinc-600 hover:text-zinc-900'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Diseño y Confección</span>
          </button>
        </div>

        <Button
          variant="ghost"
          size="sm"
          className="px-2.5 h-8 text-xs text-zinc-600 hover:text-zinc-900"
          onClick={() => {
            if (workMode === 'compostura' && isGarmentLocked) {
              setIsGarmentLocked(false);
            } else {
              setCurrentStep(1);
            }
          }}
        >
          <ArrowLeft className="w-3.5 h-3.5 mr-1" />
          {workMode === 'compostura' && isGarmentLocked ? 'Volver a prenda' : 'Cliente'}
        </Button>
      </div>

      {/* Layout Adaptativo: 1 columna centrada si aún no hay orden; 2 columnas en PC cuando ya hay prendas */}
      <div className={hasCartItems ? 'grid grid-cols-1 lg:grid-cols-12 gap-5 items-start' : 'space-y-4'}>
        {/* PANEL DE INGRESO */}
        <div className={hasCartItems ? 'lg:col-span-7 space-y-3.5' : 'space-y-3.5'}>
          {workMode === 'compostura' ? (
            <>
              {/* 1. ÚNICO CAMPO DE PRENDA (se oculta limpiamente al confirmar o elegir arreglos) */}
              {!isGarmentLocked && (
              <div
                className={`bg-white border rounded-xl p-3.5 space-y-2 shadow-xs ${
                  garmentError ? 'border-red-400 bg-red-50/30' : 'border-zinc-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-zinc-900">1. ¿Qué prenda es?</label>
                  <div className="flex items-center gap-2">
                    {garmentName.trim() && (
                      <button
                        type="button"
                        onClick={() => setIsGarmentLocked(true)}
                        className="text-[11px] font-semibold text-emerald-700 hover:underline"
                      >
                        Listo ✓
                      </button>
                    )}
                    {editingCartIndex !== null && (
                      <button
                        type="button"
                        onClick={() => resetBuilder(true)}
                        className="text-[11px] text-zinc-500 hover:text-zinc-900"
                      >
                        Cancelar edición
                      </button>
                    )}
                  </div>
                </div>

                <input
                  ref={garmentInputRef}
                  type="text"
                  value={garmentName}
                  onChange={(e) => {
                    setGarmentName(e.target.value);
                    setGarmentError(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && garmentName.trim()) {
                      setIsGarmentLocked(true);
                    }
                  }}
                  placeholder="Ej: Pantalón azul, Jeans Calvin Klein, Blazer negro..."
                  className="w-full px-3 py-2 bg-zinc-50 border border-zinc-200 rounded-lg text-sm focus:bg-white focus:border-zinc-900 outline-none"
                />

                {garmentError && (
                  <p className="text-[11px] text-red-600 font-medium">Escribe qué prenda es antes de guardar en la orden.</p>
                )}

                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <span className="text-[10px] text-zinc-400 mr-0.5">Rápido:</span>
                  {QUICK_GARMENT_HINTS.map((hint) => {
                    const isActive = detectedGarmentKey === hint.key;
                    return (
                      <button
                        key={hint.label}
                        type="button"
                        onClick={() => handleQuickHint(hint)}
                        className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${
                          isActive
                            ? 'bg-zinc-900 text-white'
                            : 'bg-zinc-100 hover:bg-zinc-200 text-zinc-600'
                        }`}
                      >
                        {hint.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              )}

              {/* 2. SELECCIÓN DE ARREGLOS */}
              <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden shadow-xs">
                <div className="px-3.5 py-2.5 bg-zinc-50 border-b border-zinc-200 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-zinc-900">
                        {isGarmentLocked ? `Arreglos para ${garmentName.trim()}` : '2. Elige los arreglos'}
                      </span>
                      {isGarmentLocked && (
                        <button
                          type="button"
                          onClick={() => setIsGarmentLocked(false)}
                          className="text-[11px] font-medium text-emerald-700 hover:underline"
                        >
                          Cambiar prenda
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowTimeForm(!showTimeForm)}
                      className="text-[11px] font-medium text-zinc-700 bg-white border border-zinc-200 px-2.5 py-1 rounded-md hover:bg-zinc-100 flex items-center gap-1"
                    >
                      <Plus className="w-3 h-3" />
                      {showTimeForm ? 'Volver al catálogo' : 'Fuera de lista (por tiempo)'}
                    </button>
                  </div>

                  {!showTimeForm && (
                    <div className="space-y-1.5">
                      <div className="relative">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 w-3.5 h-3.5" />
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

                      {/* Solo mostrar pestañas de categoría si NO hay filtro inteligente activo (o si pidió Ver todo) */}
                      {(!hasSmartFilter || showAllCategories) ? (
                        <div className="space-y-1.5">
                          {isAiFiltering && (
                            <p className="text-[11px] text-emerald-700 font-medium flex items-center gap-1">
                              <Sparkles className="w-3 h-3 animate-pulse" />
                              Analizando arreglos compatibles para "{garmentName.trim()}"...
                            </p>
                          )}
                          <div className="flex gap-1.5 overflow-x-auto pb-0.5 custom-scrollbar items-center">
                            <button
                              onClick={() => setSelectedCategory('')}
                              className={`px-2 py-0.5 rounded text-[11px] font-medium whitespace-nowrap ${
                                selectedCategory === '' ? 'bg-zinc-900 text-white' : 'bg-white border border-zinc-200 text-zinc-600 hover:bg-zinc-100'
                              }`}
                            >
                              Todos ({contextComposturaCatalog.length})
                            </button>
                            {categories.map((cat) => (
                              <button
                                key={cat}
                                onClick={() => setSelectedCategory(cat)}
                                className={`px-2 py-0.5 rounded text-[11px] font-medium whitespace-nowrap ${
                                  selectedCategory === cat ? 'bg-zinc-900 text-white' : 'bg-white border border-zinc-200 text-zinc-600 hover:bg-zinc-100'
                                }`}
                              >
                                {cat}
                              </button>
                            ))}
                            {hasSmartFilter && (
                              <button
                                type="button"
                                onClick={() => setShowAllCategories(false)}
                                className="px-2 py-0.5 rounded text-[11px] font-medium whitespace-nowrap text-emerald-700 hover:bg-emerald-50 ml-auto"
                              >
                                Volver a esta prenda
                              </button>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-600">
                          <span className="flex items-center gap-1.5 min-w-0 truncate">
                            {aiLabel && !detectedGarmentKey && <Sparkles className="w-3 h-3 text-emerald-600 shrink-0" />}
                            <span>
                              Mostrando <strong>{filteredCompostura.length}</strong> arreglos para {aiLabel && !detectedGarmentKey ? aiLabel : 'esta prenda'}
                            </span>
                          </span>
                          <button
                            type="button"
                            onClick={() => setShowAllCategories(true)}
                            className="font-semibold text-emerald-700 hover:underline shrink-0"
                          >
                            Ver todo el catálogo
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {showTimeForm ? (
                  <div className="p-3.5 space-y-3 bg-white">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-medium text-zinc-600 mb-1">Arreglo especial</label>
                        <input
                          type="text"
                          value={timeServiceName}
                          onChange={(e) => setTimeServiceName(e.target.value)}
                          placeholder="Ej: Reconstrucción de bolsillo y forro"
                          className="w-full px-3 py-1.5 bg-zinc-50 border border-zinc-200 rounded-lg text-sm outline-none focus:bg-white focus:border-zinc-900"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-zinc-600 mb-1">Horas taller</label>
                        <input
                          type="number"
                          step="0.5"
                          min="0.5"
                          value={timeServiceHours}
                          onChange={(e) => setTimeServiceHours(e.target.value)}
                          className="w-full px-3 py-1.5 bg-zinc-50 border border-zinc-200 rounded-lg text-sm outline-none focus:bg-white focus:border-zinc-900"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs text-zinc-500 flex items-center gap-2">
                        <span>
                          Sugerido ({timeServiceHours || 0}h):{' '}
                          <strong className="text-emerald-700">${suggestedComposturaPrice.toLocaleString('es-CL')}</strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => setTimeServicePrice(suggestedComposturaPrice.toLocaleString('es-CL'))}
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
                            value={timeServicePrice}
                            onChange={(e) => handlePriceChange(e.target.value, setTimeServicePrice)}
                            placeholder="0"
                            className="w-full pl-5 pr-2 py-1.5 bg-white border border-zinc-300 rounded-lg text-xs font-bold outline-none"
                          />
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          className="bg-zinc-900 text-white h-8 text-xs"
                          onClick={handleAddTimeService}
                          disabled={!timeServicePrice || Number(timeServicePrice.replace(/\./g, '')) <= 0}
                        >
                          Agregar
                        </Button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="divide-y divide-zinc-100 lg:max-h-[360px] lg:overflow-y-auto custom-scrollbar">
                    {isLoading ? (
                      <div className="py-8 text-center text-zinc-400 text-xs">Cargando catálogo...</div>
                    ) : filteredCompostura.length === 0 ? (
                      <div className="py-8 text-center text-zinc-400 text-xs">Sin resultados para "{searchTerm}".</div>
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

                        const isSelected = selectedServices.some((s) => s.catalogItemId === item.id);

                        return (
                          <div
                            key={item.id}
                            className={`transition-colors ${
                              isSelected
                                ? 'bg-emerald-50/70'
                                : isExpanded
                                ? 'bg-zinc-50'
                                : 'hover:bg-zinc-50/80'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => handleRowAction(item)}
                              className="w-full text-left flex items-center justify-between gap-3 px-3.5 py-2.5 cursor-pointer active:bg-zinc-100/80 transition-colors"
                            >
                              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                <span
                                  className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                                    isSelected
                                      ? 'bg-emerald-600 text-white'
                                      : hasRangeOrVariants
                                      ? 'bg-zinc-100 text-zinc-500'
                                      : 'border border-zinc-300 bg-white'
                                  }`}
                                >
                                  {isSelected ? (
                                    <Check className="w-3 h-3 stroke-[2.5]" />
                                  ) : hasRangeOrVariants ? (
                                    isExpanded ? (
                                      <ChevronDown className="w-3.5 h-3.5" />
                                    ) : (
                                      <ChevronRight className="w-3.5 h-3.5" />
                                    )
                                  ) : null}
                                </span>

                                <div className="min-w-0 flex-1">
                                  <p className={`text-xs sm:text-sm font-medium truncate ${isSelected ? 'text-emerald-950 font-semibold' : 'text-zinc-900'}`}>
                                    {item.name}
                                  </p>
                                  {item.description && (
                                    <p className="text-[11px] text-zinc-500 truncate">{item.description}</p>
                                  )}
                                </div>
                              </div>

                              <span
                                className={`text-xs sm:text-sm font-semibold tabular-nums whitespace-nowrap shrink-0 ${
                                  isSelected ? 'text-emerald-700' : 'text-zinc-900'
                                }`}
                              >
                                {priceLabel}
                              </span>
                            </button>

                            {isExpanded && hasRangeOrVariants && (
                              <div className="px-3.5 pb-3 pt-2 border-t border-zinc-200/70 bg-white space-y-2.5">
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
                                      <span className="text-zinc-500">Ajustar entre mínimo y máximo:</span>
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
                                    Agregar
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

              {/* 3. BARRA FIJA EN EL BORDE INFERIOR DE LA PANTALLA (NO SE MUEVE AL SCROLLEAR) */}
              {selectedServices.length > 0 && (
                <div className={`fixed ${hasCartItems ? 'bottom-14' : 'bottom-0'} left-0 right-0 z-40 lg:sticky lg:bottom-2 lg:z-30 bg-white/95 backdrop-blur-md border-t-2 lg:border-2 border-emerald-600/30 rounded-t-2xl lg:rounded-xl p-3.5 shadow-[0_-8px_30px_rgba(0,0,0,0.12)] lg:shadow-xl space-y-2 animate-in fade-in slide-in-from-bottom-2 duration-150`}>
                  <div className="max-w-3xl mx-auto space-y-2">
                  <div className="flex items-center justify-between border-b border-zinc-100 pb-1.5">
                    <span className="text-xs font-bold text-zinc-900 truncate pr-2">
                      {garmentName.trim() || 'Prenda'} · {selectedServices.length}{' '}
                      {selectedServices.length === 1 ? 'arreglo' : 'arreglos'}
                    </span>
                    <span className="text-xs font-semibold text-zinc-500 tabular-nums shrink-0">
                      {garmentTotalHours}h taller
                    </span>
                  </div>

                  <div className="space-y-1.5 max-h-36 overflow-y-auto custom-scrollbar pr-0.5">
                    {selectedServices.map((srv) => {
                      const isNoteOpen = openNoteId === srv.id || Boolean(srv.note);
                      return (
                        <div key={srv.id} className="bg-white border border-emerald-100 rounded-lg p-2 space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-medium text-zinc-900 truncate flex-1">{srv.name}</span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="font-semibold text-zinc-900 tabular-nums">
                                ${srv.price.toLocaleString('es-CL')}
                              </span>
                              <button
                                type="button"
                                onClick={() => setOpenNoteId(openNoteId === srv.id ? null : srv.id)}
                                title="Agregar detalle a este arreglo"
                                className={`px-1.5 py-0.5 rounded text-[10px] font-medium flex items-center gap-1 border ${
                                  srv.note
                                    ? 'bg-amber-50 border-amber-200 text-amber-800'
                                    : 'bg-zinc-50 border-zinc-200 text-zinc-500 hover:text-zinc-900'
                                }`}
                              >
                                <MessageSquarePlus className="w-3 h-3" />
                                <span>Nota</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setSelectedServices((prev) => prev.filter((s) => s.id !== srv.id))}
                                className="text-zinc-400 hover:text-red-600 p-0.5"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {isNoteOpen && (
                            <input
                              type="text"
                              value={srv.note || ''}
                              onChange={(e) => updateServiceNote(srv.id, e.target.value)}
                              placeholder="Detalle puntual para este arreglo (ej: subir 3 cm)..."
                              className="w-full px-2.5 py-1 bg-zinc-50 border border-zinc-200 rounded text-xs outline-none focus:bg-white focus:border-zinc-900"
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-1 border-t border-zinc-100">
                    <div>
                      <span className="block text-[10px] uppercase tracking-wider font-semibold text-zinc-500">Total prenda</span>
                      <span className="text-lg font-bold text-zinc-900 tabular-nums">
                        ${garmentSubtotal.toLocaleString('es-CL')}
                      </span>
                    </div>
                    <Button
                      type="button"
                      onClick={handleSaveGarment}
                      className="flex-1 sm:flex-none px-5 h-10 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
                    >
                      {editingCartIndex !== null ? 'Actualizar Prenda' : 'Ingresar al Carro'}
                    </Button>
                  </div>
                  </div>
                </div>
              )}
            </>
          ) : (
            /* DISEÑO Y CONFECCIÓN */
            <div className="bg-white border border-zinc-200 rounded-xl p-4 space-y-3.5 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-900">Bases de confección y valores referenciales</span>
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[200px] overflow-y-auto custom-scrollbar">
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
                    ref={garmentInputRef}
                    type="text"
                    value={garmentName}
                    onChange={(e) => {
                      setGarmentName(e.target.value);
                      setGarmentError(false);
                    }}
                    placeholder="Ej: Vestido Fiesta gasa verde esmeralda"
                    className="w-full px-3 py-1.5 bg-zinc-50 border border-zinc-200 rounded-lg text-sm focus:bg-white focus:border-zinc-900 outline-none"
                  />
                  {garmentError && (
                    <p className="text-[11px] text-red-600 mt-1 font-medium">Ingresa el nombre del diseño o prenda.</p>
                  )}
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-zinc-600 mb-1">Horas taller</label>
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
                  value={confeccionNote}
                  onChange={(e) => setConfeccionNote(e.target.value)}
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

                <div className="flex items-center gap-2">
                  <div className="relative w-32">
                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-zinc-500">$</span>
                    <input
                      type="text"
                      value={confeccionPrice}
                      onChange={(e) => handlePriceChange(e.target.value, setConfeccionPrice)}
                      placeholder="Valor $"
                      className="w-full pl-6 pr-2.5 py-1.5 bg-white border border-emerald-300 rounded-lg text-sm font-bold outline-none"
                    />
                  </div>
                  <Button
                    type="button"
                    className="bg-zinc-900 hover:bg-zinc-800 text-white h-9 text-xs sm:text-sm"
                    onClick={handleSaveGarment}
                    disabled={!confeccionPrice || Number(confeccionPrice.replace(/\./g, '')) <= 0}
                  >
                    {editingCartIndex !== null ? 'Actualizar' : 'Guardar en Orden'}
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ORDEN ACTUAL: SOLO APARECE CUANDO HAY AL MENOS 1 PRENDA (Cero ruido de $0) */}
        {hasCartItems && (
          <div className="lg:col-span-5">
            <div className="bg-white border border-zinc-200 rounded-xl shadow-sm overflow-hidden flex flex-col">
              <div className="px-4 py-3 border-b border-zinc-100 bg-zinc-50 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ShoppingBag className="w-4 h-4 text-zinc-700" />
                  <h3 className="font-semibold text-sm text-zinc-900">Orden Actual</h3>
                </div>
                <span className="text-xs font-semibold text-zinc-600 bg-zinc-200/70 px-2 py-0.5 rounded-full">
                  {cart.length} {cart.length === 1 ? 'prenda' : 'prendas'}
                </span>
              </div>

              <div className="p-3 space-y-2.5 max-h-[380px] overflow-y-auto custom-scrollbar">
                {cart.map((item, idx) => {
                  const services: GarmentServiceLine[] = Array.isArray(item.details?.services) ? item.details.services : [];
                  const isConfeccion = item.details?.workMode === 'confeccion' || item.category === 'Diseño y Confección';

                  return (
                    <div key={item.id} className="border border-zinc-200 rounded-lg overflow-hidden bg-zinc-50/50">
                      <div className="px-3 py-2 bg-zinc-100/80 border-b border-zinc-200/70 flex items-center justify-between gap-2">
                        <div className="min-w-0 flex items-center gap-2">
                          <Shirt className="w-3.5 h-3.5 text-zinc-600 shrink-0" />
                          <span className="text-xs font-bold text-zinc-900 truncate">{item.name}</span>
                          {isConfeccion && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-semibold shrink-0">
                              Confección
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <span className="text-xs font-bold text-zinc-900 tabular-nums mr-1">
                            ${item.price.toLocaleString('es-CL')}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleEditCartItem(item, idx)}
                            title="Editar prenda"
                            className="p-1 rounded hover:bg-white text-zinc-500 hover:text-zinc-900"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeFromCart(idx)}
                            title="Quitar prenda"
                            className="p-1 rounded hover:bg-white text-zinc-400 hover:text-red-600"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>

                      <div className="px-3 py-2 bg-white space-y-1">
                        {services.length > 0 ? (
                          services.map((srv) => (
                            <div key={srv.id} className="text-[11px] text-zinc-700">
                              <div className="flex justify-between gap-2">
                                <span className="truncate">• {srv.name}</span>
                                <span className="text-zinc-500 tabular-nums shrink-0">${srv.price.toLocaleString('es-CL')}</span>
                              </div>
                              {srv.note && <p className="text-[10px] text-amber-700 italic pl-2.5">Nota: {srv.note}</p>}
                            </div>
                          ))
                        ) : (
                          item.details?.notes && (
                            <p className="text-[11px] text-zinc-600 whitespace-pre-line">{item.details.notes}</p>
                          )
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="p-3.5 border-t border-zinc-100 bg-white space-y-3">
                {cart.some((i) => i.isCustom || i.category?.toLowerCase().includes('alta costura') || i.category?.toLowerCase().includes('confección')) && (
                  <div className="p-2.5 rounded-lg border border-rose-200 bg-rose-50/60 space-y-2">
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

                <div className="flex items-baseline justify-between">
                  <div>
                    <span className="text-xs text-zinc-500 block">Total Orden</span>
                    <span className="text-xl font-bold text-zinc-900 tabular-nums">${totalOrder.toLocaleString('es-CL')}</span>
                  </div>
                  <span className="text-xs text-zinc-500 flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" />
                    {Number(totalOrderHours.toFixed(1))}h taller
                  </span>
                </div>

                <Button
                  className="w-full h-10 bg-zinc-900 hover:bg-zinc-800 text-white text-sm font-semibold"
                  onClick={() => setCurrentStep(3)}
                >
                  Continuar a Producción
                  <ArrowRight className="w-4 h-4 ml-1.5" />
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>

      <HauteCoutureModal
        isOpen={isHcModalOpen}
        onClose={() => setIsHcModalOpen(false)}
        onAddToCart={addToCart}
      />
    </div>
  );
}
