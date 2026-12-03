import React from 'react';
import Navbar from '@/components/Navbar';
import Link from 'next/link';
import { Check, Clock, Users, Award, ChevronRight, Sparkles, Star } from 'lucide-react';

export const metadata = {
    title: 'Curso de Costura y Confección en Vitacura | Clases Presenciales | Elena Atelier',
    description: 'Curso de costura y confección presencial en Vitacura, Santiago. Clases de costura en grupos reducidos desde cero hasta patronaje y alta costura con materiales incluidos.',
    keywords: 'curso de costura y confección, clases costura, cursos costura vitacura, cursos sastrería santiago, academia de costura, aprender coser santiago',
    openGraph: {
        title: 'Curso de Costura y Confección en Vitacura | Elena Atelier',
        description: 'Aprende costura y confección en grupos reducidos en Av. Tabancura 1091, Vitacura. Desde iniciación hasta alta costura.',
        images: ['/curso-confeccion.png'],
    },
};

const COURSES = [
    {
        id: 'iniciacion',
        title: 'Iniciación a la Costura',
        subtitle: 'Para quienes comienzan desde cero',
        level: 'Principiante',
        levelColor: 'text-emerald-400 bg-emerald-400/10 border-emerald-400/20',
        price: 70000,
        promoPrice: 49000,
        duration: '2 sesiones · 4 horas',
        groupSize: 'Grupos reducidos',
        image: '/curso-iniciacion.png',
        badge: null,
        description: 'Aprende a usar la máquina de coser desde cero y crea tus primeros proyectos, aunque nunca hayas cosido antes.',
        includes: [
            'Uso correcto de la máquina de coser recta',
            'Funciones y partes principales',
            'Solución de problemas básicos',
            'Primer proyecto: estuche forrado con cierre',
            'Materiales incluidos',
        ],
        ideal: 'Si nunca has cosido, buscas un hobby creativo o quieres iniciarte como emprendedora.',
        schedules: ['Horarios a coordinar según disponibilidad'],
        available: true,
    },
    {
        id: 'confeccion',
        title: 'Costura & Confección',
        subtitle: 'Construye tu primera prenda completa',
        level: 'Intermedio',
        levelColor: 'text-amber-400 bg-amber-400/10 border-amber-400/20',
        price: 105000,
        promoPrice: 73500,
        duration: '3 sesiones · 6 horas',
        groupSize: 'Grupos reducidos',
        image: '/curso-confeccion.png',
        badge: null,
        description: 'Domina las técnicas de confección para crear prendas con acabados impecables: mangas, cremalleras, bolsillos.',
        includes: [
            'Técnicas de corte profesional',
            'Costuras a máquina (recta y overlock)',
            'Instalación de cierres y cremalleras',
            'Confección de bolsillos y mangas',
            'Patronaje básico escala real',
        ],
        ideal: 'Si ya sabes lo básico y quieres pasar a confeccionar prendas completas.',
        schedules: ['Horarios a coordinar según disponibilidad'],
        available: true,
    },
    {
        id: 'arreglos',
        title: 'Arreglos & Sastrería',
        subtitle: 'El arte de que la ropa te quede perfecta',
        level: 'Intermedio',
        levelColor: 'text-amber-400 bg-amber-400/10 border-amber-400/20',
        price: 80000,
        promoPrice: 65000,
        duration: '2 sesiones · 4 horas',
        groupSize: 'Grupos reducidos',
        image: '/curso-arreglos.png',
        badge: 'Próximamente',
        available: false,
        description: 'Aprende a realizar los arreglos más comunes: bastillas, entradas y salidas de ropa, ajustes de tiro y más.',
        includes: [
            'Bastillas a máquina e invisibles',
            'Entrada y salida de pantalones y faldas',
            'Ajuste de busto y cintura',
            'Arreglo de mangas y largos',
            'Uso de vaporizador profesional',
        ],
        ideal: 'Para quien quiere ahorrar en modista haciendo sus propios arreglos en casa.',
        schedules: ['Horarios a coordinar según disponibilidad'],
    },
    {
        id: 'patronaje',
        title: 'Patronaje & Diseño',
        subtitle: 'Crea tus propios moldes desde cero',
        level: 'Avanzado',
        levelColor: 'text-brand-terracotta bg-brand-terracotta/10 border-brand-terracotta/20',
        price: 120000,
        promoPrice: null,
        duration: '4 sesiones · 8 horas',
        groupSize: 'Grupos muy reducidos',
        image: '/curso-patronaje.png',
        badge: 'Próximamente',
        available: false,
        description: 'Aprende el lenguaje técnico de la costura de alta gama. Traza, escala y adapta patrones a cualquier medida.',
        includes: [
            'Sistema métrico de patronaje',
            'Trazado de patrones base (cuerpo, falda, pantalón)',
            'Escalado y grading de tallas',
            'Transformaciones y variantes de diseño',
            'Correcciones sobre el maniquí',
        ],
        ideal: 'Para costureras con experiencia que quieren trabajar con medidas propias y crear diseños originales.',
        schedules: ['Horarios a coordinar según disponibilidad'],
    },
    {
        id: 'pack',
        title: 'Pack Formación Completa',
        subtitle: 'De principiante a avanzada · Todo el año',
        level: 'Todos los niveles',
        levelColor: 'text-purple-400 bg-purple-400/10 border-purple-400/20',
        price: 1146000,
        promoPrice: 699999,
        duration: '12 meses de acceso continuo',
        groupSize: 'Todos los cursos incluidos',
        image: '/curso-pack.png',
        badge: 'Próximamente',
        available: false,
        description: 'Accede a todos los cursos actuales y los que abriremos durante el año. La inversión más inteligente si quieres una formación completa.',
        includes: [
            'Acceso a todos los cursos del catálogo 2026',
            'Todos los cursos nuevos que se abran en el año',
            '12 meses desde la fecha de compra',
            'Materiales incluidos en cada curso',
            'Hasta 3 cuotas precio contado',
        ],
        ideal: 'Para quien quiere una formación seria de principio a fin, con método, práctica constante y un ahorro real.',
        schedules: ['Horarios a coordinar según disponibilidad'],
    },
    {
        id: 'asesoria',
        title: 'Asesoría Personalizada',
        subtitle: 'Sesión 1 a 1 para tu propio proyecto',
        level: 'Todos los niveles',
        levelColor: 'text-sky-400 bg-sky-400/10 border-sky-400/20',
        price: 55000,
        promoPrice: null,
        duration: '1 hora cronológica',
        groupSize: 'Sesión individual 1 a 1',
        image: '/hero_seamstress_taller.png',
        badge: 'Agenda Abierta',
        description: 'Trae tu propio proyecto o duda puntual (moldes, calce, máquina o terminaciones) y trabaja mano a mano con una especialista.',
        includes: [
            'Atención exclusiva 1 a 1 con modista',
            'Uso de máquinas del atelier e insumos básicos',
            'Guía en calce, moldes o terminaciones',
            'No incluye telas (trae tu proyecto)',
        ],
        ideal: 'Ideal si estás atascada en una prenda, quieres ajustar un molde propio o resolver una duda técnica puntual.',
        schedules: ['Horarios a coordinar según disponibilidad'],
        available: true,
        featured: true,
    },
];

function formatCLP(amount: number) {
    return new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 }).format(amount);
}

export default function CursosPage() {
    return (
        <div className="min-h-screen bg-brand-charcoal text-white font-sans">
            <Navbar />

            {/* HERO */}
            <header className="relative min-h-[70vh] flex items-end overflow-hidden">
                <div className="absolute inset-0 z-0">
                    <img
                        src="/cursos-hero.png"
                        alt="Taller de costura Elena Atelier Vitacura"
                        className="w-full h-full object-cover opacity-50"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-brand-charcoal via-brand-charcoal/40 to-transparent" />
                    <div className="absolute inset-0 bg-gradient-to-r from-brand-charcoal/80 via-transparent to-transparent" />
                </div>

                <div className="relative z-10 max-w-7xl mx-auto px-6 md:px-12 pb-20 pt-40">
                    <p className="text-[10px] uppercase tracking-[0.4em] text-brand-sand mb-6 font-bold">Vitacura, Santiago · Cursos Presenciales</p>
                    <h1 className="font-serif text-5xl md:text-7xl text-white mb-6 leading-none">
                        Aprende el Arte<br />
                        <span className="text-brand-sand">de Coser.</span>
                    </h1>
                    <p className="text-white/60 text-lg max-w-xl leading-relaxed mb-10">
                        Desde tus primeras puntadas hasta el patronaje avanzado. Grupos reducidos, ambiente exclusivo y materiales incluidos en cada sesión.
                    </p>
                    <div className="flex flex-wrap gap-4">
                        <a href="#cursos" className="inline-flex items-center gap-2 px-8 py-4 bg-brand-sand text-brand-charcoal font-bold text-xs uppercase tracking-widest hover:bg-white transition-colors rounded-sm">
                            Ver Cursos <ChevronRight className="w-4 h-4" />
                        </a>
                        <Link
                            href="/cursos/inscripcion"
                            className="inline-flex items-center gap-2 px-8 py-4 bg-white/10 backdrop-blur-sm border border-white/20 text-white font-bold text-xs uppercase tracking-widest hover:bg-white/20 transition-colors rounded-sm"
                        >
                            Quiero Más Información
                        </Link>
                    </div>
                </div>
            </header>

            {/* SOCIAL PROOF BAR */}
            <div className="border-y border-white/10 bg-white/5 py-6">
                <div className="max-w-7xl mx-auto px-6 flex flex-wrap justify-center gap-10 text-center">
                    {[
                        { label: 'Años impartiendo cursos', value: '4+' },
                        { label: 'Alumnas formadas', value: '500+' },
                        { label: 'Cursos disponibles', value: '6' },
                        { label: 'Materiales incluidos', value: '100%' },
                    ].map(item => (
                        <div key={item.label} className="space-y-1">
                            <p className="font-serif text-3xl text-brand-sand">{item.value}</p>
                            <p className="text-[10px] uppercase tracking-widest text-white/40 font-bold">{item.label}</p>
                        </div>
                    ))}
                </div>
            </div>

            {/* ELENA CHRISTMAS EDITORIAL BANNER */}
            <section className="max-w-7xl mx-auto px-6 md:px-12 pt-14">
                <div className="relative overflow-hidden rounded-sm border border-[#d4af37]/40 bg-gradient-to-r from-[#3a0b13] via-[#20060b] to-[#11221b] shadow-2xl grid grid-cols-1 lg:grid-cols-12 items-stretch">
                    {/* Photo side */}
                    <div className="relative lg:col-span-5 min-h-[320px] sm:min-h-[380px] overflow-hidden">
                        <img
                            src="/elena-navidad.jpg"
                            alt="Elena La Costurera - Especial Navidad en Vitacura"
                            className="w-full h-full object-cover object-top"
                        />
                        <div className="hidden lg:block absolute inset-y-0 right-0 w-24 bg-gradient-to-r from-transparent to-[#20060b]" />
                        <div className="lg:hidden absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#20060b] to-transparent" />
                    </div>

                    {/* Editorial copy side */}
                    <div className="lg:col-span-7 p-8 sm:p-10 md:p-12 flex flex-col justify-center space-y-5 relative z-10">
                        <div className="flex flex-col items-stretch w-max">
                            <div className="flex justify-between w-full font-serif text-xl sm:text-2xl font-black uppercase text-white leading-none">
                                <span>E</span><span>L</span><span>E</span><span>N</span><span>A</span>
                            </div>
                            <div
                                className="font-sans text-[0.6rem] font-bold uppercase text-white/75 mt-1 text-center"
                                style={{ letterSpacing: '0.35em', marginRight: '-0.35em' }}
                            >
                                La Costurera
                            </div>
                        </div>

                        <div className="space-y-2">
                            <p className="font-serif italic text-3xl sm:text-4xl text-[#f5e1a4] leading-none">
                                Esta Navidad
                            </p>
                            <h2 className="font-serif text-2xl sm:text-3xl text-white leading-snug">
                                Regala o regálate una experiencia de atelier con{' '}
                                <span className="text-emerald-400 font-bold">30% OFF</span>
                            </h2>
                        </div>

                        <p className="text-white/75 text-sm leading-relaxed max-w-xl">
                            Aprende costura desde cero junto a nuestro equipo en Vitacura.{' '}
                            <strong className="text-white">Iniciación a la Costura ($49.000)</strong> y{' '}
                            <strong className="text-white">Costura &amp; Confección ($73.500)</strong> con máquinas y materiales incluidos, horarios a coordinar contigo y vigencia de 6 meses para regalo.
                        </p>

                        <div className="flex flex-wrap items-center gap-4 pt-1">
                            <a
                                href="#cursos"
                                className="inline-flex items-center gap-2 px-8 py-4 rounded-full bg-brand-sand text-brand-charcoal font-bold text-xs uppercase tracking-[0.2em] hover:bg-white transition-all shadow-lg"
                            >
                                Ver Cursos con 30% OFF <ChevronRight className="w-4 h-4" />
                            </a>
                            <span className="text-[11px] text-white/50">
                                Válido por todo diciembre · No incluye Asesoría Personalizada
                            </span>
                        </div>
                    </div>
                </div>
            </section>

            {/* COURSES GRID */}
            <section id="cursos" className="max-w-7xl mx-auto px-6 md:px-12 py-24">
                <div className="text-center mb-16">
                    <p className="text-[10px] uppercase tracking-[0.4em] text-brand-sand mb-4 font-bold">Catálogo 2026</p>
                    <h2 className="font-serif text-4xl md:text-5xl text-white">Elige tu camino</h2>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-8">
                    {[...COURSES].sort((a, b) => Number(b.available) - Number(a.available)).map(course => (
                        <article
                            key={course.id}
                            className={`relative flex flex-col rounded-sm overflow-hidden border transition-all duration-300 group ${
                                !course.available
                                    ? 'border-white/5 opacity-75'
                                    : course.featured
                                        ? 'border-brand-sand/40 shadow-[0_0_60px_rgba(245,242,235,0.08)] hover:-translate-y-1'
                                        : 'border-white/10 hover:border-white/20 hover:-translate-y-1'
                            } bg-white/5 backdrop-blur-sm`}
                        >
                            {/* Badge */}
                            {course.badge && (
                                <div className={`absolute top-4 right-4 z-20 px-3 py-1 text-[9px] font-bold uppercase tracking-widest rounded-full ${
                                    !course.available
                                        ? 'bg-white/15 text-white/80 border border-white/20 backdrop-blur-sm'
                                        : 'bg-brand-terracotta text-white'
                                }`}>
                                    {course.badge}
                                </div>
                            )}

                            {/* Image */}
                            <div className="relative h-52 overflow-hidden">
                                <img
                                    src={course.image}
                                    alt={course.title}
                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                                />
                                <div className="absolute inset-0 bg-gradient-to-t from-brand-charcoal/80 to-transparent" />
                                <div className={`absolute bottom-4 left-4 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[9px] font-bold uppercase tracking-wider border ${course.levelColor}`}>
                                    <span className="w-1.5 h-1.5 rounded-full bg-current" />
                                    {course.level}
                                </div>
                            </div>

                            {/* Content */}
                            <div className="flex flex-col flex-grow p-7 space-y-5">
                                <div>
                                    <h3 className="font-serif text-2xl text-white mb-1">{course.title}</h3>
                                    <p className="text-brand-sand/60 text-xs uppercase tracking-widest font-bold">{course.subtitle}</p>
                                </div>

                                <p className="text-white/60 text-sm leading-relaxed">{course.description}</p>

                                {/* Info row */}
                                <div className="flex items-center gap-5 text-[10px] text-white/40 uppercase tracking-widest font-bold">
                                    <span className="flex items-center gap-1.5"><Clock className="w-3 h-3" />{course.duration}</span>
                                    <span className="flex items-center gap-1.5"><Users className="w-3 h-3" />{course.groupSize}</span>
                                </div>

                                {/* What's included */}
                                <ul className="space-y-2">
                                    {course.includes.slice(0, 4).map((item, i) => (
                                        <li key={i} className="flex items-start gap-2.5 text-xs text-white/70">
                                            <Check className="w-3.5 h-3.5 text-brand-sand shrink-0 mt-0.5" />
                                            {item}
                                        </li>
                                    ))}
                                </ul>

                                {/* Schedules */}
                                <div className="bg-white/5 border border-white/10 rounded-sm p-4 space-y-1.5">
                                    <p className="text-[9px] uppercase tracking-widest font-bold text-brand-sand">Horarios disponibles</p>
                                    {course.schedules.map((s, i) => (
                                        <p key={i} className="text-xs text-white/60">{s}</p>
                                    ))}
                                </div>

                                {/* Price & CTA */}
                                <div className="mt-auto pt-2 space-y-4">
                                    <div className="flex items-end flex-wrap gap-2.5">
                                        {course.promoPrice ? (
                                            <>
                                                <span className="font-serif text-3xl font-bold text-white">{formatCLP(course.promoPrice)}</span>
                                                <span className="text-sm text-white/30 line-through mb-1">{formatCLP(course.price)}</span>
                                                <span className="text-xs font-bold text-emerald-400 mb-1.5">
                                                    · {Math.round(((course.price - course.promoPrice) / course.price) * 100)}% OFF
                                                </span>
                                            </>
                                        ) : (
                                            <span className="font-serif text-3xl font-bold text-white">{formatCLP(course.price)}</span>
                                        )}
                                    </div>

                                    <Link
                                        href={`/cursos/inscripcion?curso=${course.id}`}
                                        className={`w-full flex items-center justify-center gap-2 py-4 text-xs uppercase tracking-widest font-bold rounded-sm transition-all ${
                                            !course.available
                                                ? 'bg-white/5 text-white/60 hover:bg-white/10 border border-white/10'
                                                : course.featured
                                                    ? 'bg-brand-sand text-brand-charcoal hover:bg-white'
                                                    : 'bg-white/10 text-white hover:bg-white/20 border border-white/10'
                                        }`}
                                    >
                                        {course.available ? 'Quiero Inscribirme' : 'Próximamente · Lista de Espera'} <ChevronRight className="w-3.5 h-3.5" />
                                    </Link>
                                </div>
                            </div>
                        </article>
                    ))}
                </div>
            </section>

            {/* WHY ELENA */}
            <section className="border-t border-white/10 bg-white/5 py-24">
                <div className="max-w-7xl mx-auto px-6 md:px-12">
                    <div className="text-center mb-16">
                        <p className="text-[10px] uppercase tracking-[0.4em] text-brand-sand mb-4 font-bold">¿Por qué elegirnos?</p>
                        <h2 className="font-serif text-4xl text-white">El atelier donde aprendes de verdad</h2>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                        {[
                            { icon: Award, title: 'Experiencia comprobada', desc: 'Más de 4 años y 500 alumnas formadas en un ambiente exclusivo de alta costura, no una academia masiva.' },
                            { icon: Users, title: 'Grupos muy reducidos', desc: 'Máximo 6 personas por clase. Tu aprendizaje tiene atención personalizada, porque nos importa que aprendas bien.' },
                            { icon: Sparkles, title: 'Materiales incluidos', desc: 'No tienes que comprar nada. Cada curso incluye todos los materiales que necesitas para completar tu proyecto.' },
                        ].map(item => (
                            <div key={item.title} className="p-8 border border-white/10 rounded-sm bg-white/5 space-y-4">
                                <div className="w-12 h-12 rounded-full bg-brand-sand/10 flex items-center justify-center">
                                    <item.icon className="w-6 h-6 text-brand-sand" />
                                </div>
                                <h3 className="font-serif text-xl text-white">{item.title}</h3>
                                <p className="text-white/50 text-sm leading-relaxed">{item.desc}</p>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            {/* LOCATION CTA */}
            <section className="py-24 text-center">
                <div className="max-w-2xl mx-auto px-6 space-y-6">
                    <p className="text-[10px] uppercase tracking-[0.4em] text-brand-sand font-bold">Atelier Físico</p>
                    <h2 className="font-serif text-4xl text-white">Tabancura 1091, Oficina 319<br />Vitacura, Santiago</h2>
                    <p className="text-white/50 text-sm">Horario de clases: Lunes a Sábado, 10:30 – 19:00 hrs</p>
                    <div className="flex flex-col sm:flex-row gap-4 justify-center pt-4">
                        <Link
                            href="/cursos/inscripcion"
                            className="inline-flex items-center justify-center gap-2 px-8 py-4 bg-brand-sand text-brand-charcoal font-bold text-xs uppercase tracking-widest hover:bg-white transition-colors rounded-sm"
                        >
                            Reservar mi Lugar
                        </Link>
                        <Link
                            href="/"
                            className="inline-flex items-center justify-center gap-2 px-8 py-4 bg-white/10 border border-white/20 text-white font-bold text-xs uppercase tracking-widest hover:bg-white/20 transition-colors rounded-sm"
                        >
                            Conocer el Atelier
                        </Link>
                    </div>
                </div>
            </section>
        </div>
    );
}
