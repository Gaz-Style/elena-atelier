'use client';

import React, { useState, useEffect } from 'react';
import {
  BookOpen,
  Sparkles,
  ArrowRight,
  ArrowLeft,
  Feather,
  Check,
  Loader2,
  Printer,
  Send,
  Heart,
  RotateCcw,
} from 'lucide-react';
import { BITACORA_CHAPTERS } from '@/lib/bitacora-julieta-chapters';

interface ChapterEntry {
  answer: string;
  reflection?: string;
  followUpQuestion?: string;
  principleTitle?: string;
  principleSummary?: string;
  followUpAnswer?: string;
  closingNote?: string;
  keyInsight?: string;
  completed?: boolean;
}

interface SynthesisData {
  letterTitle: string;
  openingLetter: string;
  strengths: string[];
  leadershipPillars: { title: string; insight: string }[];
  threeCommitments: string[];
  birthdayWish: string;
}

const STORAGE_KEY = 'elena_bitacora_julieta_v1';

export default function BitacoraClient() {
  const [view, setView] = useState<'cover' | 'chapter' | 'letter'>('cover');
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [entries, setEntries] = useState<Record<number, ChapterEntry>>({});
  const [synthesis, setSynthesis] = useState<SynthesisData | null>(null);
  const [sharedWithDad, setSharedWithDad] = useState(false);

  const [isLoadingReflect, setIsLoadingReflect] = useState(false);
  const [isLoadingDeepen, setIsLoadingDeepen] = useState(false);
  const [isLoadingSynthesis, setIsLoadingSynthesis] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);

  // Restore saved notebook progress from localStorage
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        if (saved.entries) setEntries(saved.entries);
        if (saved.synthesis) setSynthesis(saved.synthesis);
        if (typeof saved.activeIndex === 'number') setActiveIndex(saved.activeIndex);
        if (saved.sharedWithDad) setSharedWithDad(true);
      }
    } catch {}
    setHydrated(true);
  }, []);

  // Auto-save notebook progress
  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ entries, synthesis, activeIndex, sharedWithDad })
      );
    } catch {}
  }, [entries, synthesis, activeIndex, sharedWithDad, hydrated]);

  const chapter = BITACORA_CHAPTERS[activeIndex];
  const currentEntry: ChapterEntry = entries[chapter.id] || { answer: '' };

  const completedCount = BITACORA_CHAPTERS.filter((c) => entries[c.id]?.completed || entries[c.id]?.reflection).length;
  const allChaptersReflected = BITACORA_CHAPTERS.every((c) => Boolean(entries[c.id]?.reflection));

  const updateEntry = (chapterId: number, patch: Partial<ChapterEntry>) => {
    setEntries((prev) => ({
      ...prev,
      [chapterId]: {
        ...(prev[chapterId] || { answer: '' }),
        ...patch,
      },
    }));
  };

  const handleReflect = async () => {
    const answerText = (currentEntry.answer || '').trim();
    if (answerText.length < 8) {
      setErrorMsg('Tómate un momento para escribir al menos una frase completa antes de continuar.');
      return;
    }
    setErrorMsg(null);
    setIsLoadingReflect(true);
    try {
      const res = await fetch('/api/bitacora-julieta', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'reflect',
          chapterId: chapter.id,
          answer: answerText,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setErrorMsg(json.error || 'No pudimos conectar con la mentora. Intenta nuevamente.');
      } else {
        updateEntry(chapter.id, {
          reflection: json.data.reflection,
          followUpQuestion: json.data.followUpQuestion,
          principleTitle: json.data.principleTitle,
          principleSummary: json.data.principleSummary,
        });
      }
    } catch {
      setErrorMsg('Error de conexión. Tu texto sigue guardado, intenta de nuevo en unos segundos.');
    } finally {
      setIsLoadingReflect(false);
    }
  };

  const handleDeepen = async () => {
    const followUpText = (currentEntry.followUpAnswer || '').trim();
    if (followUpText.length < 4) {
      setErrorMsg('Escribe una idea breve para cerrar este capítulo, o pasa directo al siguiente.');
      return;
    }
    setErrorMsg(null);
    setIsLoadingDeepen(true);
    try {
      const res = await fetch('/api/bitacora-julieta', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'deepen',
          chapterId: chapter.id,
          initialAnswer: currentEntry.answer,
          followUpQuestion: currentEntry.followUpQuestion,
          followUpAnswer: followUpText,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setErrorMsg(json.error || 'No pudimos generar el cierre del capítulo.');
      } else {
        updateEntry(chapter.id, {
          closingNote: json.data.closingNote,
          keyInsight: json.data.keyInsight,
          completed: true,
        });
      }
    } catch {
      setErrorMsg('Error de conexión. Intenta nuevamente.');
    } finally {
      setIsLoadingDeepen(false);
    }
  };

  const handleGoNext = async () => {
    setErrorMsg(null);
    updateEntry(chapter.id, { completed: true });
    if (activeIndex < BITACORA_CHAPTERS.length - 1) {
      setActiveIndex(activeIndex + 1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      await handleGenerateLetter();
    }
  };

  const handleGenerateLetter = async () => {
    setErrorMsg(null);
    setIsLoadingSynthesis(true);
    try {
      const payloadEntries = BITACORA_CHAPTERS.map((c) => ({
        chapterId: c.id,
        answer: entries[c.id]?.answer || '',
        followUpAnswer: entries[c.id]?.followUpAnswer || '',
      })).filter((e) => e.answer.trim().length > 0);

      const res = await fetch('/api/bitacora-julieta', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'synthesize', entries: payloadEntries }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setErrorMsg(json.error || 'No pudimos redactar tu carta de cierre todavía.');
      } else {
        setSynthesis(json.data);
        setView('letter');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } catch {
      setErrorMsg('Error de conexión al crear tu carta. Intenta nuevamente.');
    } finally {
      setIsLoadingSynthesis(false);
    }
  };

  const handleShareWithDad = async () => {
    if (!synthesis || isSharing) return;
    setIsSharing(true);
    setErrorMsg(null);
    try {
      const payloadEntries = BITACORA_CHAPTERS.map((c) => ({
        chapterId: c.id,
        answer: entries[c.id]?.answer || '',
        followUpAnswer: entries[c.id]?.followUpAnswer || '',
      }));
      const res = await fetch('/api/bitacora-julieta', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'share',
          entries: payloadEntries,
          synthesis,
          shareWithDad: true,
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setSharedWithDad(true);
      } else {
        setErrorMsg('No pudimos enviarla ahora. Puedes usar "Guardar PDF" para compartirla tú misma.');
      }
    } catch {
      setErrorMsg('Error de conexión al enviar. Puedes guardar el PDF igualmente.');
    } finally {
      setIsSharing(false);
    }
  };

  // ─── COVER VIEW ─────────────────────────────────────────────────────────────
  if (view === 'cover') {
    const hasProgress = completedCount > 0;
    return (
      <div className="min-h-screen bg-[#FAF7F2] text-[#1F1D1A] flex flex-col justify-between selection:bg-[#EBDAC8]">
        <div className="max-w-2xl mx-auto w-full px-6 py-16 md:py-24">
          <div className="text-center space-y-6">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full border border-[#DFD5C5] bg-white/70 text-[11px] uppercase tracking-[0.25em] text-[#8F654C] font-medium">
              <Feather className="w-3.5 h-3.5" />
              <span>Bitácora de Atelier · Edición Personal</span>
            </div>

            <div className="space-y-3 pt-2">
              <p className="text-xs uppercase tracking-[0.3em] text-[#8E8375]">
                Primer Mes · Hacia los 21
              </p>
              <h1 className="font-serif text-4xl md:text-6xl font-normal tracking-tight text-[#1F1D1A] leading-[1.12]">
                Hola, Julieta.
              </h1>
            </div>

            <div className="w-14 h-[1px] bg-[#C5A052] mx-auto my-6" />

            <p className="text-base md:text-lg text-[#4D453E] leading-relaxed font-light max-w-xl mx-auto">
              Todo objeto valioso empieza con un primer prototipo. Este cuaderno no es una evaluación ni una lista de correcciones: es un espacio tranquilo para mirar tu primer mes de trabajo, conversar sobre lo que sentiste y empezar a diseñar tu propia forma de liderar.
            </p>
          </div>

          <div className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white/80 border border-[#E8E0D2] rounded-2xl p-5">
              <p className="font-serif text-lg text-[#1F1D1A] mb-1.5">5 capítulos breves</p>
              <p className="text-xs text-[#6B6157] leading-relaxed">
                Inspirados en maestros del diseño de objetos, el arte y la literatura (Eames, Kintsugi, Pixar, Rilke).
              </p>
            </div>
            <div className="bg-white/80 border border-[#E8E0D2] rounded-2xl p-5">
              <p className="font-serif text-lg text-[#1F1D1A] mb-1.5">Diálogo real</p>
              <p className="text-xs text-[#6B6157] leading-relaxed">
                Cada vez que escribes, una mentora reflexiona contigo y te acompaña con preguntas para la vida.
              </p>
            </div>
            <div className="bg-white/80 border border-[#E8E0D2] rounded-2xl p-5">
              <p className="font-serif text-lg text-[#1F1D1A] mb-1.5">A tu ritmo</p>
              <p className="text-xs text-[#6B6157] leading-relaxed">
                Se guarda automáticamente en tu dispositivo. Al terminar, recibes tu propia Carta de Cierre.
              </p>
            </div>
          </div>

          <div className="mt-12 flex flex-col items-center gap-4">
            <button
              onClick={() => setView('chapter')}
              className="group inline-flex items-center gap-3 px-8 py-4 rounded-full bg-[#1F1D1A] text-[#FAF7F2] hover:bg-[#3A342E] transition-all text-xs uppercase tracking-[0.22em] font-semibold shadow-lg shadow-[#1F1D1A]/10"
            >
              <span>{hasProgress ? `Continuar mi bitácora (${completedCount}/5)` : 'Abrir mi bitácora'}</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </button>

            {synthesis && (
              <button
                onClick={() => setView('letter')}
                className="text-xs text-[#8F654C] hover:text-[#1F1D1A] underline underline-offset-4 transition-colors"
              >
                Ver mi Carta de Cierre guardada
              </button>
            )}

            <p className="text-[11px] text-[#9A8F82] mt-2">
              Tómate un café o un té · Toma unos 15 minutos sin apuro
            </p>
          </div>
        </div>

        <footer className="py-6 text-center text-[11px] tracking-[0.2em] uppercase text-[#A89E91]">
          Elena La Costurera · Atelier Vitacura
        </footer>
      </div>
    );
  }

  // ─── LETTER VIEW (FINAL SYNTHESIS) ──────────────────────────────────────────
  if (view === 'letter' && synthesis) {
    return (
      <div className="min-h-screen bg-[#FAF7F2] text-[#1F1D1A] py-10 md:py-16 px-4 md:px-6 selection:bg-[#EBDAC8]">
        <div className="max-w-3xl mx-auto">
          {/* Top Bar (Hidden when printing) */}
          <div className="flex flex-wrap items-center justify-between gap-3 mb-8 print:hidden">
            <button
              onClick={() => setView('chapter')}
              className="inline-flex items-center gap-2 text-xs text-[#6B6157] hover:text-[#1F1D1A] transition-colors"
            >
              <ArrowLeft className="w-4 h-4" /> Volver a los capítulos
            </button>
            <div className="flex items-center gap-2.5">
              <button
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-[#D8CEBE] bg-white hover:bg-[#F3EDE3] text-xs font-medium text-[#1F1D1A] transition-colors"
              >
                <Printer className="w-3.5 h-3.5" /> Guardar PDF
              </button>
            </div>
          </div>

          {/* Archival Book Letter Card */}
          <article className="bg-white border border-[#E5DDD0] rounded-3xl p-8 md:p-14 shadow-sm print:shadow-none print:border-0 print:p-0 space-y-10">
            <header className="text-center space-y-4 border-b border-[#EFE8DC] pb-8">
              <p className="text-[11px] uppercase tracking-[0.3em] text-[#B87654] font-semibold">
                Bitácora de Atelier · Carta de Cierre
              </p>
              <h1 className="font-serif text-3xl md:text-5xl font-normal text-[#1F1D1A] leading-tight">
                {synthesis.letterTitle}
              </h1>
              <p className="text-xs text-[#8E8375] tracking-widest uppercase">
                Julieta · Primer Mes &amp; Rumbo a los 21
              </p>
            </header>

            <section className="space-y-4">
              {synthesis.openingLetter.split(/\n+/).map((p, idx) => (
                <p key={idx} className="text-base md:text-[17px] text-[#3B3530] leading-[1.8] font-light">
                  {p}
                </p>
              ))}
            </section>

            {/* Strengths */}
            <section className="bg-[#FAF7F2] border border-[#EBE3D6] rounded-2xl p-6 md:p-8 space-y-4">
              <h2 className="font-serif text-xl text-[#1F1D1A] flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#C5A052]" />
                Lo que ya traes contigo
              </h2>
              <ul className="space-y-2.5">
                {(synthesis.strengths || []).map((st, idx) => (
                  <li key={idx} className="flex items-start gap-3 text-sm text-[#433C36] leading-relaxed">
                    <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#B87654] flex-shrink-0" />
                    <span>{st}</span>
                  </li>
                ))}
              </ul>
            </section>

            {/* Leadership Pillars */}
            <section className="space-y-4">
              <h2 className="font-serif text-2xl text-[#1F1D1A]">
                Tres herramientas para liderar (en el taller y en la vida)
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {(synthesis.leadershipPillars || []).map((pillar, idx) => (
                  <div
                    key={idx}
                    className="border border-[#EAE2D4] rounded-2xl p-5 bg-white space-y-2"
                  >
                    <span className="text-[10px] uppercase tracking-[0.25em] text-[#B87654] font-bold">
                      Principio 0{idx + 1}
                    </span>
                    <h3 className="font-serif text-lg text-[#1F1D1A] leading-snug">{pillar.title}</h3>
                    <p className="text-xs text-[#5E554D] leading-relaxed">{pillar.insight}</p>
                  </div>
                ))}
              </div>
            </section>

            {/* Her 3 Commitments */}
            <section className="border-t border-b border-[#EFE8DC] py-8 space-y-4">
              <h2 className="font-serif text-2xl text-[#1F1D1A]">
                Mis 3 acuerdos para este segundo mes
              </h2>
              <ol className="space-y-3">
                {(synthesis.threeCommitments || []).map((c, idx) => (
                  <li key={idx} className="flex items-start gap-3.5 text-sm md:text-[15px] text-[#2B2622] leading-relaxed">
                    <span className="w-6 h-6 rounded-full bg-[#1F1D1A] text-[#FAF7F2] text-xs font-serif flex items-center justify-center flex-shrink-0 mt-0.5">
                      {idx + 1}
                    </span>
                    <span>{c}</span>
                  </li>
                ))}
              </ol>
            </section>

            {/* Birthday Wish */}
            <section className="text-center max-w-xl mx-auto pt-2 space-y-3">
              <Heart className="w-5 h-5 text-[#B87654] mx-auto" />
              <p className="font-serif italic text-lg md:text-xl text-[#3A332C] leading-relaxed">
                “{synthesis.birthdayWish}”
              </p>
              <p className="text-[11px] uppercase tracking-[0.25em] text-[#9A8F82] pt-2">
                Con cariño hacia tus 21 años · 18 de enero
              </p>
            </section>
          </article>

          {/* Transparent Optional Sharing with Dad (Hidden in print) */}
          <div className="mt-8 bg-white border border-[#E5DDD0] rounded-2xl p-6 md:p-8 print:hidden">
            {sharedWithDad ? (
              <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="flex items-center gap-3 text-emerald-800">
                  <div className="w-10 h-10 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center flex-shrink-0">
                    <Check className="w-5 h-5 text-emerald-700" />
                  </div>
                  <div>
                    <p className="font-serif text-lg text-[#1F1D1A]">Carta compartida con papá</p>
                    <p className="text-xs text-[#6B6157]">
                      Ya le llegó a su correo para que puedan conversar tranquilos sobre tus 3 acuerdos tomando un café.
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
                <div className="space-y-1">
                  <h3 className="font-serif text-xl text-[#1F1D1A]">
                    ¿Quieres compartir esta carta con tu papá?
                  </h3>
                  <p className="text-xs text-[#6B6157] leading-relaxed max-w-md">
                    Es 100% tu decisión. Si eliges compartirla, le enviaremos esta Carta de Cierre y tus reflexiones para que puedan conversar con calma sobre cómo apoyarte mejor en tu segundo mes.
                  </p>
                </div>
                <button
                  onClick={handleShareWithDad}
                  disabled={isSharing}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-full bg-[#B87654] hover:bg-[#9E6142] disabled:opacity-60 text-white text-xs uppercase tracking-[0.18em] font-semibold transition-colors whitespace-nowrap"
                >
                  {isSharing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" /> Enviando...
                    </>
                  ) : (
                    <>
                      <Send className="w-3.5 h-3.5" /> Compartir con papá
                    </>
                  )}
                </button>
              </div>
            )}
            {errorMsg && <p className="text-xs text-rose-600 mt-3">{errorMsg}</p>}
          </div>

          <div className="mt-6 text-center print:hidden">
            <button
              onClick={() => {
                if (window.confirm('¿Quieres comenzar una bitácora nueva en blanco?')) {
                  localStorage.removeItem(STORAGE_KEY);
                  setEntries({});
                  setSynthesis(null);
                  setSharedWithDad(false);
                  setActiveIndex(0);
                  setView('cover');
                }
              }}
              className="inline-flex items-center gap-1.5 text-[11px] text-[#9A8F82] hover:text-[#4D453E] transition-colors"
            >
              <RotateCcw className="w-3 h-3" /> Empezar una bitácora nueva
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ─── CHAPTER VIEW (INTERACTIVE SOCRATIC JOURNAL) ────────────────────────────
  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#1F1D1A] selection:bg-[#EBDAC8] pb-20">
      {/* Top Minimal Progress Bar */}
      <header className="sticky top-0 z-30 bg-[#FAF7F2]/90 backdrop-blur-md border-b border-[#EAE2D4]">
        <div className="max-w-3xl mx-auto px-5 py-3.5 flex items-center justify-between gap-4">
          <button
            onClick={() => setView('cover')}
            className="inline-flex items-center gap-2 text-xs text-[#6B6157] hover:text-[#1F1D1A] transition-colors"
          >
            <BookOpen className="w-4 h-4 text-[#B87654]" />
            <span className="font-serif text-sm text-[#1F1D1A]">Bitácora · Julieta</span>
          </button>

          <nav className="flex items-center gap-1.5">
            {BITACORA_CHAPTERS.map((ch, idx) => {
              const isDone = Boolean(entries[ch.id]?.reflection);
              const isCurrent = idx === activeIndex;
              return (
                <button
                  key={ch.id}
                  onClick={() => {
                    setErrorMsg(null);
                    setActiveIndex(idx);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  title={`Capítulo ${ch.roman}: ${ch.title}`}
                  className={`w-8 h-8 rounded-full font-serif text-xs transition-all flex items-center justify-center border ${
                    isCurrent
                      ? 'bg-[#1F1D1A] text-[#FAF7F2] border-[#1F1D1A] scale-105'
                      : isDone
                      ? 'bg-[#EDE4D6] text-[#5B4938] border-[#D7C7AE]'
                      : 'bg-white text-[#9A8F82] border-[#E6DDD0] hover:border-[#C7B9A5]'
                  }`}
                >
                  {ch.roman}
                </button>
              );
            })}
            {synthesis && (
              <button
                onClick={() => setView('letter')}
                className="ml-1 px-3 h-8 rounded-full bg-[#B87654] text-white text-[11px] font-medium hover:bg-[#9E6142] transition-colors"
              >
                Carta
              </button>
            )}
          </nav>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-5 pt-10 md:pt-14 space-y-8">
        {/* Chapter Header */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-[11px] uppercase tracking-[0.22em] text-[#B87654] font-semibold">
            <span>Capítulo {chapter.roman} de V</span>
            <span className="text-[#CFC4B4]">·</span>
            <span className="text-[#7D7165]">{chapter.themeLabel}</span>
          </div>

          <h1 className="font-serif text-3xl md:text-5xl font-normal text-[#1F1D1A] leading-tight">
            {chapter.title}
          </h1>
          <p className="text-base text-[#6A5F55] font-light">{chapter.subtitle}</p>
        </section>

        {/* Referent Story & Epigraph Card */}
        <section className="bg-white border border-[#E7DFD1] rounded-3xl p-6 md:p-8 shadow-sm space-y-5">
          <div className="flex items-center justify-between border-b border-[#F1EAE0] pb-3.5">
            <div>
              <p className="text-xs font-semibold text-[#1F1D1A]">{chapter.referentName}</p>
              <p className="text-[11px] text-[#8E8375]">{chapter.referentRole}</p>
            </div>
            <Feather className="w-4 h-4 text-[#C5A052]" />
          </div>

          <blockquote className="border-l-2 border-[#C5A052] pl-4 py-0.5">
            <p className="font-serif italic text-lg md:text-xl text-[#2B2622] leading-relaxed">
              {chapter.epigraph}
            </p>
            <footer className="text-xs text-[#8A7D6F] mt-1.5">— {chapter.epigraphAuthor}</footer>
          </blockquote>

          <p className="text-sm md:text-[15px] text-[#4A423B] leading-[1.8] font-light">
            {chapter.story}
          </p>
        </section>

        {/* Step 1: Main Reflective Question */}
        <section className="bg-white border border-[#E7DFD1] rounded-3xl p-6 md:p-8 shadow-sm space-y-4">
          <p className="text-[11px] uppercase tracking-[0.22em] text-[#8E8375] font-semibold">
            Para tu bitácora
          </p>
          <h2 className="font-serif text-xl md:text-2xl text-[#1F1D1A] leading-snug">
            {chapter.mainQuestion}
          </h2>

          <textarea
            rows={5}
            value={currentEntry.answer}
            onChange={(e) => updateEntry(chapter.id, { answer: e.target.value })}
            placeholder={chapter.placeholder}
            className="w-full rounded-2xl bg-[#FAF7F2] border border-[#E2D8C8] focus:border-[#B87654] focus:ring-2 focus:ring-[#B87654]/15 focus:outline-none p-4 text-sm md:text-[15px] text-[#1F1D1A] placeholder:text-[#A89E91] leading-relaxed resize-y"
          />

          <div className="flex flex-wrap gap-2">
            {chapter.guidingHints.map((hint, i) => (
              <span
                key={i}
                className="text-[11px] text-[#7D7165] bg-[#F5EFE5] px-3 py-1 rounded-full"
              >
                {hint}
              </span>
            ))}
          </div>

          {errorMsg && (
            <p className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2">
              {errorMsg}
            </p>
          )}

          <div className="pt-2 flex items-center justify-end">
            <button
              onClick={handleReflect}
              disabled={isLoadingReflect}
              className="inline-flex items-center gap-2.5 px-6 py-3 rounded-full bg-[#1F1D1A] hover:bg-[#3A342E] disabled:opacity-60 text-[#FAF7F2] text-xs uppercase tracking-[0.18em] font-semibold transition-all"
            >
              {isLoadingReflect ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Leyendo tu reflexión...
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5 text-[#D8B76E]" />
                  {currentEntry.reflection ? 'Volver a reflexionar' : 'Reflexionar con mi mentora'}
                </>
              )}
            </button>
          </div>
        </section>

        {/* Step 2: Live Socratic Mentor Reflection */}
        {currentEntry.reflection && (
          <section className="bg-[#FFFDF9] border border-[#DECBAE] rounded-3xl p-6 md:p-8 shadow-sm space-y-6 animate-in fade-in slide-in-from-bottom-3 duration-500">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[10px] uppercase tracking-[0.25em] text-[#B87654] font-bold">
                  Devolución de tu Mentora
                </p>
                {currentEntry.principleTitle && (
                  <h3 className="font-serif text-2xl text-[#1F1D1A] mt-1">
                    {currentEntry.principleTitle}
                  </h3>
                )}
              </div>
              <Sparkles className="w-5 h-5 text-[#C5A052] flex-shrink-0" />
            </div>

            <div className="space-y-3.5">
              {currentEntry.reflection.split(/\n+/).map((p, idx) => (
                <p key={idx} className="text-sm md:text-[15px] text-[#3B3530] leading-[1.8]">
                  {p}
                </p>
              ))}
            </div>

            {currentEntry.principleSummary && (
              <div className="bg-[#FAF4EA] border border-[#E8D9C1] rounded-2xl px-4 py-3 text-xs text-[#6B4F38] italic font-serif">
                ✦ {currentEntry.principleSummary}
              </div>
            )}

            {/* Follow-up Socratic Question */}
            {currentEntry.followUpQuestion && (
              <div className="pt-4 border-t border-[#EFE6D8] space-y-4">
                <p className="text-[11px] uppercase tracking-[0.2em] text-[#8E8375] font-semibold">
                  Una pregunta más para profundizar
                </p>
                <p className="font-serif text-lg md:text-xl text-[#1F1D1A] leading-snug">
                  {currentEntry.followUpQuestion}
                </p>

                <textarea
                  rows={3}
                  value={currentEntry.followUpAnswer || ''}
                  onChange={(e) => updateEntry(chapter.id, { followUpAnswer: e.target.value })}
                  placeholder="Si te nace ir un paso más hondo, escríbelo aquí..."
                  className="w-full rounded-2xl bg-[#FAF7F2] border border-[#E2D8C8] focus:border-[#B87654] focus:ring-2 focus:ring-[#B87654]/15 focus:outline-none p-4 text-sm text-[#1F1D1A] placeholder:text-[#A89E91] leading-relaxed resize-y"
                />

                {!currentEntry.closingNote && (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <button
                      onClick={handleDeepen}
                      disabled={isLoadingDeepen}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#B87654] hover:bg-[#9E6142] disabled:opacity-60 text-white text-xs uppercase tracking-[0.16em] font-semibold transition-colors"
                    >
                      {isLoadingDeepen ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" /> Pensando contigo...
                        </>
                      ) : (
                        <>
                          <Feather className="w-3.5 h-3.5" /> Cerrar este capítulo
                        </>
                      )}
                    </button>

                    <button
                      onClick={handleGoNext}
                      disabled={isLoadingSynthesis}
                      className="inline-flex items-center gap-1.5 text-xs text-[#7D7165] hover:text-[#1F1D1A] transition-colors"
                    >
                      {activeIndex < BITACORA_CHAPTERS.length - 1
                        ? 'Pasar al siguiente capítulo →'
                        : 'Ir a mi Carta de Cierre →'}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Closing Note after deepening */}
            {currentEntry.closingNote && (
              <div className="pt-5 border-t border-[#EFE6D8] space-y-4 animate-in fade-in duration-500">
                <div className="space-y-3">
                  {currentEntry.closingNote.split(/\n+/).map((p, idx) => (
                    <p key={idx} className="text-sm md:text-[15px] text-[#3B3530] leading-[1.8]">
                      {p}
                    </p>
                  ))}
                </div>
                {currentEntry.keyInsight && (
                  <div className="bg-[#1F1D1A] text-[#FAF7F2] rounded-2xl p-5 text-center space-y-1">
                    <p className="text-[10px] uppercase tracking-[0.28em] text-[#D8B76E]">
                      Guardado en tu bitácora
                    </p>
                    <p className="font-serif italic text-base md:text-lg">
                      “{currentEntry.keyInsight}”
                    </p>
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {/* Bottom Navigation */}
        <footer className="pt-4 flex flex-wrap items-center justify-between gap-4 border-t border-[#EAE2D4]">
          <button
            onClick={() => {
              setErrorMsg(null);
              if (activeIndex > 0) {
                setActiveIndex(activeIndex - 1);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              } else {
                setView('cover');
              }
            }}
            className="inline-flex items-center gap-2 text-xs text-[#6B6157] hover:text-[#1F1D1A] transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            {activeIndex > 0 ? `Capítulo ${BITACORA_CHAPTERS[activeIndex - 1].roman}` : 'Portada'}
          </button>

          {currentEntry.reflection && (
            <button
              onClick={handleGoNext}
              disabled={isLoadingSynthesis}
              className="inline-flex items-center gap-2.5 px-7 py-3.5 rounded-full bg-[#1F1D1A] hover:bg-[#3A342E] disabled:opacity-60 text-[#FAF7F2] text-xs uppercase tracking-[0.2em] font-semibold transition-all shadow-md shadow-[#1F1D1A]/10"
            >
              {isLoadingSynthesis ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Redactando tu Carta de Cierre...
                </>
              ) : activeIndex < BITACORA_CHAPTERS.length - 1 ? (
                <>
                  Siguiente: Capítulo {BITACORA_CHAPTERS[activeIndex + 1].roman}
                  <ArrowRight className="w-4 h-4" />
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4 text-[#D8B76E]" />
                  {allChaptersReflected ? 'Crear mi Carta de Cierre' : 'Ver mi Carta de Cierre'}
                </>
              )}
            </button>
          )}
        </footer>
      </main>
    </div>
  );
}
