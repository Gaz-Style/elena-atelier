'use client';

import React, { Suspense, useState, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import { CheckCircle2, Gift, Sparkles, MessageCircle, Loader2 } from 'lucide-react';

function Regalo2027Content() {
  const searchParams = useSearchParams();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [birthday, setBirthday] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [activated, setActivated] = useState<{ code: string; firstName: string } | null>(null);

  useEffect(() => {
    const qName = searchParams.get('name');
    const qEmail = searchParams.get('email');
    if (qName) setFullName(qName);
    if (qEmail) setEmail(qEmail);
  }, [searchParams]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/regalo-2027', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name: fullName,
          email,
          phone,
          birthday,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || 'Ocurrió un error al activar tu Gift Card.');
      } else {
        setActivated({ code: data.code, firstName: data.firstName });
      }
    } catch {
      setError('Error de conexión. Intenta nuevamente.');
    } finally {
      setLoading(false);
    }
  };

  const waUrl = activated
    ? `https://wa.me/56972812907?text=${encodeURIComponent(
        `Hola, activé mi Gift Card de Año Nuevo 20% OFF (código ${activated.code}) para arreglos en enero y febrero, y me gustaría agendar una cita.`
      )}`
    : 'https://wa.me/56972812907';

  return (
    <main className="min-h-screen bg-[#0E1216] text-[#F5E9D3] flex items-center justify-center px-4 py-12 selection:bg-[#C5A052]/30">
      <div className="w-full max-w-md bg-[#14191F] border border-[#D8B76E]/30 rounded-3xl shadow-2xl overflow-hidden">
        {/* Top Tag Hole */}
        <div className="flex justify-center pt-6">
          <div className="w-3 h-3 rounded-full bg-[#0E1216] border border-[#D8B76E]/30" />
        </div>

        {/* Brand Header */}
        <div className="text-center px-6 pt-5 pb-6 border-b border-dashed border-[#D8B76E]/25">
          <p className="font-serif text-2xl font-black tracking-[0.35em] text-[#F5E9D3] pl-[0.35em]">
            ELENA
          </p>
          <p className="text-[9px] font-bold tracking-[0.42em] text-[#D8B76E] uppercase mt-1.5 pl-[0.42em]">
            LA COSTURERA
          </p>
        </div>

        <div className="p-7 sm:p-8">
          {!activated ? (
            <>
              <div className="text-center mb-7">
                <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.25em] uppercase text-[#D8B76E] mb-2">
                  <Sparkles className="w-3.5 h-3.5" />
                  Gift Card · Año Nuevo 2027
                </span>
                <h1 className="font-serif italic text-3xl text-white leading-tight">
                  20% de Descuento
                </h1>
                <p className="text-xs text-[#C9C1B4] mt-2.5 leading-relaxed font-light">
                  Válido en arreglos durante enero y febrero 2027. Activa tu beneficio completando tus datos y recibe además un detalle especial en tu cumpleaños.
                </p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="block text-[10px] uppercase tracking-[0.18em] text-[#D8B76E] mb-1.5 font-semibold">
                    Nombre completo
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Ej. María José Pérez"
                    className="w-full bg-[#0E1216] border border-[#D8B76E]/25 rounded-lg px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-[#D8B76E]"
                  />
                </div>

                <div>
                  <label className="block text-[10px] uppercase tracking-[0.18em] text-[#D8B76E] mb-1.5 font-semibold">
                    Correo electrónico
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="tu@correo.cl"
                    className="w-full bg-[#0E1216] border border-[#D8B76E]/25 rounded-lg px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-[#D8B76E]"
                  />
                </div>

                <div>
                  <label className="block text-[10px] uppercase tracking-[0.18em] text-[#D8B76E] mb-1.5 font-semibold">
                    WhatsApp
                  </label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+56 9 1234 5678"
                    className="w-full bg-[#0E1216] border border-[#D8B76E]/25 rounded-lg px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-[#D8B76E]"
                  />
                </div>

                <div>
                  <label className="block text-[10px] uppercase tracking-[0.18em] text-[#D8B76E] mb-1.5 font-semibold">
                    Fecha de nacimiento
                  </label>
                  <input
                    type="date"
                    required
                    value={birthday}
                    onChange={(e) => setBirthday(e.target.value)}
                    className="w-full bg-[#0E1216] border border-[#D8B76E]/25 rounded-lg px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#D8B76E] [color-scheme:dark]"
                  />
                </div>

                {error && (
                  <p className="text-xs text-red-400 bg-red-950/40 border border-red-900/50 rounded-lg px-3 py-2">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full mt-2 bg-[#C5A052] hover:bg-[#D4B166] disabled:opacity-60 text-[#0E1216] font-bold text-xs uppercase tracking-[0.2em] py-3.5 rounded-lg transition flex items-center justify-center gap-2 cursor-pointer"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Activando...
                    </>
                  ) : (
                    <>
                      <Gift className="w-4 h-4" />
                      Activar mi 20% OFF
                    </>
                  )}
                </button>
              </form>
            </>
          ) : (
            <div className="text-center py-4 space-y-5">
              <div className="w-14 h-14 rounded-full bg-[#C5A052]/15 border border-[#D8B76E]/40 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-7 h-7 text-[#D8B76E]" />
              </div>

              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.25em] text-[#D8B76E]">
                  Gift Card Activada
                </p>
                <h2 className="font-serif italic text-2xl text-white mt-1">
                  ¡Felicidades, {activated.firstName}!
                </h2>
                <p className="text-xs text-[#C9C1B4] mt-2 leading-relaxed">
                  Tu 20% de descuento en arreglos (válido durante enero y febrero 2027) ya está registrado en nuestro atelier.
                </p>
              </div>

              <div className="bg-[#0E1216] border border-dashed border-[#D8B76E]/50 rounded-xl py-4 px-5">
                <p className="text-[10px] uppercase tracking-[0.22em] text-[#9A9389]">
                  Tu código personal
                </p>
                <p className="font-mono text-2xl font-bold tracking-[0.15em] text-[#D8B76E] mt-1">
                  {activated.code}
                </p>
              </div>

              <a
                href={waUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full bg-[#C5A052] hover:bg-[#D4B166] text-[#0E1216] font-bold text-xs uppercase tracking-[0.18em] py-3.5 px-5 rounded-lg transition inline-flex items-center justify-center gap-2"
              >
                <MessageCircle className="w-4 h-4" />
                Agendar por WhatsApp
              </a>
            </div>
          )}

          <p className="text-center text-[10px] text-[#7D776E] mt-7 leading-relaxed">
            Av. Tabancura 1091, Of. 319 · Vitacura<br />
            www.elenalacosturera.cl
          </p>
        </div>
      </div>
    </main>
  );
}

export default function Regalo2027Page() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#0E1216]" />}>
      <Regalo2027Content />
    </Suspense>
  );
}
