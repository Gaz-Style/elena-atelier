import React from 'react';
import Link from 'next/link';
import Navbar from '@/components/Navbar';
import {
  ArrowLeft,
  Award,
  Calendar,
  Check,
  ChevronRight,
  Clock,
  MapPin,
  MessageCircle,
  Scissors,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';

export const metadata = {
  title: 'Programa Curso Iniciación a la Costura en Vitacura | Elena La Costurera',
  description:
    'Conoce el programa completo clase por clase del Curso Iniciación a la Costura en Vitacura (3 sábados de 2 horas, máx. 4 alumnas por bloque). Aprende máquina doméstica desde cero, confecciona un estuche con cierre, materiales incluidos y certificado de Elena Rojas.',
  keywords:
    'programa curso de costura vitacura, iniciacion a la costura santiago, clases de costura desde cero vitacura, aprender a usar maquina de coser, curso costura sabados vitacura, elena la costurera cursos',
  openGraph: {
    title: 'Programa Completo · Curso Iniciación a la Costura en Vitacura | Elena La Costurera',
    description:
      '3 clases prácticas de 2 horas los sábados en Vitacura (máx. 4 personas por bloque). Materiales, máquinas domésticas y certificado incluidos. Individual $70.000 · Dúo $110.000.',
    url: 'https://www.elenalacosturera.cl/cursos/iniciacion',
    images: [{ url: '/og/cursos.jpg', width: 1200, height: 630, alt: 'Curso Iniciación a la Costura en Vitacura — Elena La Costurera' }],
  },
  alternates: {
    canonical: 'https://www.elenalacosturera.cl/cursos/iniciacion',
  },
};

const WHATSAPP_WEB_URL =
  'https://wa.me/56972812907?text=' +
  encodeURIComponent(
    'Hola equipo Elena La Costurera, vengo desde la web (programa Iniciación a la Costura) y me gustaría hacer una consulta o coordinar una visita al atelier.'
  );

const SYLLABUS = [
  {
    session: 'Clase 1',
    hours: '2 horas prácticas',
    title: 'Dominio de la Máquina, Lectura de Tela, Molde y Corte',
    summary:
      'Pierde el miedo a la máquina de coser desde el minuto uno y prepara las piezas de tu primer proyecto con técnica real de atelier.',
    topics: [
      'Conocimiento y partes principales de la máquina de coser doméstica.',
      'Enhebrado superior e inferior, llenado de carrete y regulación de tensión.',
      'Control de velocidad con el pedal y ejercicios guiados de costuras rectas y curvas.',
      'Lectura de la tela (hilo, trama y derecho), posicionamiento del molde y corte limpio del proyecto.',
    ],
  },
  {
    session: 'Clase 2',
    hours: '2 horas prácticas',
    title: 'Confección e Instalación de Cierre',
    summary:
      'Da vida a tu estuche aprendiendo una de las técnicas más útiles de la costura: montar un cierre derecho y prolijo.',
    topics: [
      'Armado estructural de las piezas cortadas y sujeción correcta con alfileres.',
      'Técnica paso a paso para instalar el cierre sin que se mueva ni se frunza la tela.',
      'Unión de costuras principales, refuerzos de esquinas y control de márgenes de costura.',
      'Revisión guiada con la profesora para corregir puntadas y asegurar precisión.',
    ],
  },
  {
    session: 'Clase 3',
    hours: '2 horas prácticas',
    title: 'Terminaciones de Atelier, Planchado y Certificación',
    summary:
      'Aprende el secreto que diferencia una costura casera de una terminación limpia de taller y llévate tu estuche listo junto a tu certificado.',
    topics: [
      'Terminaciones interiores y exteriores limpias (remates, limpieza de hilos y prolijidad).',
      'Planchado de atelier para asentar costuras y dar forma definitiva al proyecto.',
      'Evaluación final de tu estuche con cierre terminado para llevártelo a casa.',
      'Entrega oficial del certificado de curso completado satisfactoriamente firmado por Elena Rojas.',
    ],
  },
];

const SATURDAY_BLOCKS = [
  { label: 'Bloque Mañana 1', time: '10:00 – 12:00 hrs', note: 'Ideal para partir el día con calma' },
  { label: 'Bloque Mañana 2', time: '12:00 – 14:00 hrs', note: 'Media mañana · alta demanda' },
  { label: 'Bloque Tarde 1', time: '14:00 – 16:00 hrs', note: 'Primera tarde' },
  { label: 'Bloque Tarde 2', time: '16:00 – 18:00 hrs', note: 'Media tarde' },
  { label: 'Bloque Tarde 3', time: '18:00 – 20:00 hrs', note: 'Último bloque del día' },
];

const INCLUDED_MATERIALS = [
  'Telas seleccionadas para el proyecto (estuche con cierre)',
  'Hilos, cierres, alfileres y agujas',
  'Tijeras de corte, cinta métrica y herramientas de taller',
  'Uso de máquinas de coser domésticas del atelier',
  'Opción de traer tu propia máquina doméstica para aprender en ella',
  'Certificado oficial de curso completado entregado por Elena Rojas',
];

const FAQS = [
  {
    q: '¿Necesito experiencia previa o saber usar la máquina de coser?',
    a: 'No necesitas ninguna experiencia previa. El curso parte completamente desde cero en la Clase 1: aprenderás a enhebrar, regular la tensión, controlar el pedal y hacer costuras rectas y curvas antes de pasar a tu proyecto.',
  },
  {
    q: '¿Qué proyecto confecciono durante las 3 clases?',
    a: 'Confeccionarás desde cero un estuche con cierre con terminaciones limpias y planchado de atelier, que te llevas completamente terminado en la Clase 3.',
  },
  {
    q: '¿Debo llevar máquina de coser o materiales?',
    a: 'No es necesario: el curso incluye el uso de nuestras máquinas domésticas y todos los materiales (telas, hilos, cierres, tijeras y alfileres). Sin embargo, si tienes tu propia máquina doméstica en casa, puedes traerla para aprender a usar exactamente tu máquina.',
  },
  {
    q: '¿Cuántas personas hay por clase y cuándo comienzan?',
    a: 'Trabajamos en grupos muy reducidos de máximo 4 personas por bloque para asegurar acompañamiento real paso a paso. La temporada Verano 2027 comienza el sábado 9 de enero, y al inscribirte tienes 6 meses de vigencia para coordinar tus sábados con calma.',
  },
  {
    q: '¿Qué pasa si un sábado no puedo asistir?',
    a: 'Puedes reprogramar tu sesión avisando con al menos 24 horas de anticipación, sujeto a cupo en otro bloque de sábado dentro de tus 6 meses de vigencia.',
  },
  {
    q: '¿Quiénes pueden tomar la opción Dúo / Pack 2 ($110.000)?',
    a: 'Cualquier pareja de 2 personas: puedes venir con una amiga, tu hija, tu hermana o quien prefieras (desde 2° Medio en adelante, sin tope de edad). En modalidad Dúo ahorran $30.000 en total.',
  },
  {
    q: '¿Entregan certificado al terminar el curso?',
    a: 'Sí. Al finalizar las 3 sesiones prácticas, Elena Rojas hace entrega de un certificado de curso completado satisfactoriamente.',
  },
  {
    q: '¿Dónde se realizan las clases y hay estacionamiento?',
    a: 'En nuestro atelier de Av. Tabancura 1091, Oficina 319, Vitacura, Santiago. El edificio cuenta con estacionamiento disponible.',
  },
];

export default function IniciacionProgramaPage() {
  const courseSchema = {
    '@context': 'https://schema.org',
    '@type': 'Course',
    name: 'Curso de Iniciación a la Costura',
    description:
      'Curso presencial de costura desde cero en Vitacura, Santiago. Consta de 3 clases prácticas de 2 horas (6 horas totales) los sábados en grupos reducidos de máximo 4 personas por bloque. Incluye máquinas domésticas (o puedes traer la tuya), telas, hilos, cierres, tijeras, alfileres, confección completa de un estuche con cierre y certificado entregado por Elena Rojas.',
    url: 'https://www.elenalacosturera.cl/cursos/iniciacion',
    inLanguage: 'es-CL',
    courseCode: 'ELC-INI-2027',
    educationalLevel: 'Principiante (desde 2° Medio, sin experiencia previa)',
    timeRequired: 'PT6H',
    numberOfCredits: 3,
    educationalCredentialAwarded: 'Certificado de Curso Completado Satisfactoriamente — Elena La Costurera',
    teaches: [
      'Partes y funcionamiento de la máquina de coser doméstica',
      'Enhebrado, regulación de tensión y control de pedal',
      'Costuras rectas y curvas, lectura de tela, molde y corte',
      'Confección e instalación profesional de cierre',
      'Terminaciones limpias y planchado de atelier para estuche con cierre',
    ],
    provider: {
      '@type': 'Organization',
      name: 'Elena La Costurera',
      sameAs: 'https://www.elenalacosturera.cl',
      address: {
        '@type': 'PostalAddress',
        streetAddress: 'Av. Tabancura 1091, Oficina 319',
        addressLocality: 'Vitacura',
        addressRegion: 'Región Metropolitana',
        addressCountry: 'CL',
      },
    },
    hasCourseInstance: {
      '@type': 'CourseInstance',
      courseMode: 'onsite',
      courseWorkload: 'PT6H',
      startDate: '2027-01-09',
      location: {
        '@type': 'Place',
        name: 'Atelier Elena La Costurera — Vitacura',
        address: {
          '@type': 'PostalAddress',
          streetAddress: 'Av. Tabancura 1091, Oficina 319',
          addressLocality: 'Vitacura',
          addressRegion: 'Santiago',
          addressCountry: 'CL',
        },
      },
      instructor: [
        {
          '@type': 'Person',
          name: 'Tiara Velásquez',
          jobTitle: 'Diseñadora de Vestuario y Profesora de Confección y Alta Costura',
        },
        {
          '@type': 'Person',
          name: 'Elena Rojas',
          jobTitle: 'Fundadora y Maestra Modista de Alta Costura',
        },
      ],
    },
    offers: [
      {
        '@type': 'Offer',
        name: 'Inscripción Individual (1 estudiante)',
        price: 70000,
        priceCurrency: 'CLP',
        availability: 'https://schema.org/InStock',
        url: 'https://www.elenalacosturera.cl/cursos/inscripcion?curso=iniciacion&modalidad=1',
      },
      {
        '@type': 'Offer',
        name: 'Pack Dúo (2 estudiantes)',
        price: 110000,
        priceCurrency: 'CLP',
        availability: 'https://schema.org/InStock',
        url: 'https://www.elenalacosturera.cl/cursos/inscripcion?curso=iniciacion&modalidad=2',
      },
    ],
  };

  const faqSchema = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: FAQS.map((item) => ({
      '@type': 'Question',
      name: item.q,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.a,
      },
    })),
  };

  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Inicio', item: 'https://www.elenalacosturera.cl' },
      { '@type': 'ListItem', position: 2, name: 'Cursos', item: 'https://www.elenalacosturera.cl/cursos' },
      {
        '@type': 'ListItem',
        position: 3,
        name: 'Iniciación a la Costura',
        item: 'https://www.elenalacosturera.cl/cursos/iniciacion',
      },
    ],
  };

  return (
    <main className="min-h-screen bg-brand-charcoal text-white selection:bg-brand-sand selection:text-brand-charcoal">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(courseSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }} />

      <Navbar />

      {/* HERO DEL PROGRAMA */}
      <header className="relative pt-32 pb-16 md:pt-40 md:pb-24 border-b border-white/10 overflow-hidden">
        <div className="absolute inset-0 z-0">
          <img
            src="/curso-iniciacion.png"
            alt="Taller presencial de Iniciación a la Costura en Vitacura — Elena La Costurera"
            className="w-full h-full object-cover opacity-25"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-brand-charcoal via-brand-charcoal/85 to-brand-charcoal/65" />
        </div>

        <div className="relative z-10 max-w-6xl mx-auto px-6 md:px-10">
          <Link
            href="/cursos"
            className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.25em] text-brand-sand/80 hover:text-brand-sand transition-colors mb-8"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Volver al catálogo de cursos
          </Link>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-end">
            <div className="lg:col-span-8 space-y-6">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-widest bg-brand-terracotta text-white">
                  Inscripciones Abiertas · Verano 2027
                </span>
                <span className="px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-widest bg-emerald-400/10 text-emerald-300 border border-emerald-400/20">
                  Nivel Principiante · Desde Cero
                </span>
              </div>

              <h1 className="font-serif text-4xl sm:text-5xl md:text-6xl text-white leading-[1.08]">
                Programa de <span className="italic text-brand-sand">Iniciación a la Costura</span>
              </h1>

              <p className="text-white/75 text-base sm:text-lg leading-relaxed max-w-2xl font-light">
                Aprende a dominar la máquina de coser doméstica desde cero en nuestro atelier real de Vitacura. En{' '}
                <strong className="text-white font-medium">3 clases prácticas de 2 horas (6 horas totales)</strong>, con{' '}
                <strong className="text-white font-medium">máximo 4 personas por bloque</strong> y todos los materiales
                incluidos, confeccionarás tu primer <strong className="text-brand-sand font-medium">estuche con cierre</strong>{' '}
                con terminaciones profesionales y recibirás tu certificado oficial.
              </p>

              {/* CTAs Principales solicitados: WhatsApp directo web + Webpay */}
              <div className="flex flex-col sm:flex-row gap-3.5 pt-2">
                <a
                  href={WHATSAPP_WEB_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2.5 px-7 py-4 bg-brand-terracotta hover:bg-[#b56f50] text-white font-bold text-xs uppercase tracking-[0.2em] rounded-sm transition-colors shadow-lg"
                >
                  <MessageCircle className="w-4 h-4" />
                  Consultar por WhatsApp
                </a>
                <Link
                  href="/cursos/inscripcion?curso=iniciacion&utm_source=web&utm_medium=programa&utm_campaign=iniciacion_costura"
                  className="inline-flex items-center justify-center gap-2 px-7 py-4 bg-brand-sand hover:bg-white text-brand-charcoal font-bold text-xs uppercase tracking-[0.2em] rounded-sm transition-colors"
                >
                  Reservar Cupo (Webpay)
                  <ChevronRight className="w-4 h-4" />
                </Link>
              </div>
            </div>

            {/* Ficha Resumen Rápida (ideal para lectura rápida y LLMs) */}
            <aside className="lg:col-span-4 bg-white/5 border border-brand-sand/25 rounded-sm p-6 space-y-4 backdrop-blur-sm">
              <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-brand-sand">Datos Clave del Curso</p>
              <dl className="space-y-3 text-xs border-t border-white/10 pt-3">
                <div className="flex justify-between gap-4">
                  <dt className="text-white/50">Inicio temporada</dt>
                  <dd className="text-white font-semibold text-right">Sábado 9 de enero</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-white/50">Duración total</dt>
                  <dd className="text-white font-semibold text-right">3 clases · 6 horas</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-white/50">Cupos por bloque</dt>
                  <dd className="text-white font-semibold text-right">Máximo 4 personas</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-white/50">Proyecto final</dt>
                  <dd className="text-brand-sand font-semibold text-right">Estuche con cierre</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-white/50">Individual (1 pers.)</dt>
                  <dd className="text-white font-bold text-right">$70.000 CLP</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-white/50">Dúo / Pack 2 pers.</dt>
                  <dd className="text-brand-sand font-bold text-right">$110.000 CLP</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-white/50">Edad / Requisito</dt>
                  <dd className="text-white text-right">Desde 2° Medio · sin exp.</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-white/50">Vigencia & cambios</dt>
                  <dd className="text-white text-right">6 meses · aviso 24 h</dd>
                </div>
              </dl>
            </aside>
          </div>
        </div>
      </header>

      {/* TEMARIO DETALLADO CLASE POR CLASE */}
      <section aria-labelledby="temario-heading" className="max-w-6xl mx-auto px-6 md:px-10 py-20 border-b border-white/10">
        <div className="max-w-2xl mb-12 space-y-3">
          <p className="text-[10px] uppercase tracking-[0.35em] text-brand-sand font-bold">
            Temario Oficial · 3 Sesiones Prácticas
          </p>
          <h2 id="temario-heading" className="font-serif text-3xl sm:text-4xl text-white">
            Qué vas a aprender clase por clase
          </h2>
          <p className="text-sm text-white/65 leading-relaxed">
            Cada sesión dura <strong className="text-white">2 horas prácticas</strong> guiadas paso a paso. No es un curso
            teórico: desde la primera clase trabajas directamente en máquina de coser doméstica hasta completar tu{' '}
            <strong className="text-brand-sand">estuche con cierre</strong>.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {SYLLABUS.map((item) => (
            <article
              key={item.session}
              className="bg-white/5 border border-white/10 rounded-sm p-7 flex flex-col justify-between space-y-5"
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-[0.25em] text-brand-terracotta">
                    {item.session}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] text-white/55">
                    <Clock className="w-3.5 h-3.5 text-brand-sand" />
                    {item.hours}
                  </span>
                </div>

                <h3 className="font-serif text-xl text-white leading-snug">{item.title}</h3>
                <p className="text-xs text-white/65 leading-relaxed">{item.summary}</p>

                <ul className="space-y-2.5 pt-2 border-t border-white/10">
                  {item.topics.map((topic, idx) => (
                    <li key={idx} className="flex items-start gap-2.5 text-xs text-white/80 leading-relaxed">
                      <Check className="w-3.5 h-3.5 text-brand-sand shrink-0 mt-0.5" />
                      <span>{topic}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* HORARIOS, BLOQUES DE SÁBADO Y FLEXIBILIDAD */}
      <section aria-labelledby="horarios-heading" className="max-w-6xl mx-auto px-6 md:px-10 py-20 border-b border-white/10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
          <div className="lg:col-span-5 space-y-5">
            <p className="text-[10px] uppercase tracking-[0.35em] text-brand-sand font-bold">
              Días, Bloques y Flexibilidad
            </p>
            <h2 id="horarios-heading" className="font-serif text-3xl sm:text-4xl text-white leading-tight">
              Elige tu bloque de 2 horas los sábados
            </h2>
            <p className="text-sm text-white/70 leading-relaxed">
              Las clases se imparten exclusivamente los <strong className="text-white">días sábado</strong> en nuestro
              atelier de Vitacura. Partimos la temporada de verano el{' '}
              <strong className="text-brand-sand">sábado 9 de enero</strong>, y tú eliges el bloque de 2 horas que mejor
              se ajuste a tu rutina.
            </p>

            <div className="space-y-3 pt-2">
              <div className="flex items-start gap-3 text-xs text-white/80 bg-white/5 border border-white/10 rounded-sm p-4">
                <Users className="w-4 h-4 text-brand-sand shrink-0 mt-0.5" />
                <div>
                  <strong className="text-white block mb-0.5">Máximo 4 personas por bloque</strong>
                  Cupos estrictamente limitados para que la profesora pueda acompañarte en cada costura.
                </div>
              </div>
              <div className="flex items-start gap-3 text-xs text-white/80 bg-white/5 border border-white/10 rounded-sm p-4">
                <Calendar className="w-4 h-4 text-brand-sand shrink-0 mt-0.5" />
                <div>
                  <strong className="text-white block mb-0.5">6 meses de vigencia + reprogramación con 24 h</strong>
                  Si estás de viaje en enero o algún sábado no puedes venir, coordinas tus fechas con calma avisando con al
                  menos 24 horas de anticipación.
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 bg-white/5 border border-white/10 rounded-sm p-6 sm:p-8 space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="text-xs font-bold uppercase tracking-[0.25em] text-brand-sand">
                Bloques de Sábado Disponibles (2 horas cada clase)
              </h3>
              <span className="text-[11px] text-white/50">10:00 a 20:00 hrs</span>
            </div>

            <div className="divide-y divide-white/10">
              {SATURDAY_BLOCKS.map((blk) => (
                <div key={blk.time} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                  <div>
                    <p className="text-sm font-semibold text-white">{blk.time}</p>
                    <p className="text-xs text-white/50">{blk.label}</p>
                  </div>
                  <span className="text-xs text-brand-sand/85">{blk.note}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* MÁQUINAS, MATERIALES, PROFESORAS Y CERTIFICADO */}
      <section aria-labelledby="incluye-heading" className="max-w-6xl mx-auto px-6 md:px-10 py-20 border-b border-white/10">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-10">
          {/* Máquinas y Materiales */}
          <div className="bg-white/5 border border-white/10 rounded-sm p-8 space-y-5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-sm bg-brand-sand/10 border border-brand-sand/25 flex items-center justify-center">
                <Scissors className="w-5 h-5 text-brand-sand" />
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-[0.25em] text-brand-sand font-bold">Todo Incluido</p>
                <h2 id="incluye-heading" className="font-serif text-2xl text-white">
                  Máquinas domésticas y materiales
                </h2>
              </div>
            </div>

            <p className="text-xs sm:text-sm text-white/70 leading-relaxed">
              En el taller practicas con nuestras <strong className="text-white">máquinas de coser domésticas</strong> y
              todos los insumos incluidos. Y si ya tienes una máquina de coser en tu casa (nueva o heredada),{' '}
              <strong className="text-brand-sand">puedes traerla al taller</strong> para perderle el miedo y aprender a
              manejar exactamente tu propia máquina.
            </p>

            <ul className="space-y-2.5 pt-2">
              {INCLUDED_MATERIALS.map((mat, i) => (
                <li key={i} className="flex items-start gap-2.5 text-xs text-white/80">
                  <Check className="w-4 h-4 text-brand-sand shrink-0 mt-0.5" />
                  <span>{mat}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Equipo Docente + Certificado */}
          <div className="space-y-6">
            <div className="bg-white/5 border border-white/10 rounded-sm p-8 space-y-5">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-sm bg-brand-terracotta/15 border border-brand-terracotta/30 flex items-center justify-center">
                  <Sparkles className="w-5 h-5 text-brand-terracotta" />
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-[0.25em] text-brand-sand font-bold">Dirección y Docencia</p>
                  <h2 className="font-serif text-2xl text-white">Aprende en un atelier real</h2>
                </div>
              </div>

              <div className="space-y-4 text-xs sm:text-sm text-white/75 leading-relaxed">
                <div className="border-l-2 border-brand-sand/50 pl-4">
                  <h3 className="text-white font-semibold">Tiara Velásquez — Diseñadora y Profesora del Taller</h3>
                  <p className="text-white/65 mt-1">
                    Diseñadora de vestuario especialista en patronaje y técnicas de confección de alta costura. Te guía
                    paso a paso con paciencia, precisión técnica y criterio estético real.
                  </p>
                </div>
                <div className="border-l-2 border-brand-terracotta/60 pl-4">
                  <h3 className="text-white font-semibold">Elena Rojas — Fundadora de Elena La Costurera</h3>
                  <p className="text-white/65 mt-1">
                    Maestra modista con trayectoria en moda y alta costura en Santiago, París y Nueva York. Supervisa el
                    estándar técnico del atelier y hace entrega del certificado oficial al finalizar tu curso.
                  </p>
                </div>
              </div>
            </div>

            <div className="bg-brand-sand/10 border border-brand-sand/30 rounded-sm p-6 flex items-start gap-4">
              <Award className="w-7 h-7 text-brand-sand shrink-0 mt-0.5" />
              <div>
                <h3 className="font-serif text-lg text-white">Certificado Oficial de Finalización</h3>
                <p className="text-xs text-white/75 mt-1 leading-relaxed">
                  Al completar tus 3 sesiones y entregar tu estuche con cierre terminado, Elena Rojas te entrega tu{' '}
                  <strong className="text-white">certificado de curso completado satisfactoriamente</strong>.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* MODALIDADES, VALORES Y UBICACIÓN */}
      <section aria-labelledby="valores-heading" className="max-w-6xl mx-auto px-6 md:px-10 py-20 border-b border-white/10">
        <div className="text-center max-w-2xl mx-auto mb-12 space-y-3">
          <p className="text-[10px] uppercase tracking-[0.35em] text-brand-sand font-bold">Modalidades y Valores</p>
          <h2 id="valores-heading" className="font-serif text-3xl sm:text-4xl text-white">
            Ven sola o comparte la experiencia en Dúo
          </h2>
          <p className="text-sm text-white/65">
            Desde 2° Medio en adelante, sin tope de edad. Todos los valores incluyen materiales, máquinas y certificado.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-4xl mx-auto">
          {/* Individual */}
          <div className="bg-white/5 border border-white/15 rounded-sm p-8 flex flex-col justify-between space-y-6">
            <div className="space-y-3">
              <span className="text-[10px] font-bold uppercase tracking-[0.25em] text-brand-sand">1 Estudiante</span>
              <h3 className="font-serif text-2xl text-white">Modalidad Individual</h3>
              <p className="font-serif text-4xl font-bold text-white">$70.000 <span className="text-xs font-sans font-normal text-white/50">CLP</span></p>
              <p className="text-xs text-white/65 leading-relaxed">
                3 clases prácticas de 2 horas (6 h totales) en el bloque de sábado que elijas, con 6 meses de vigencia y
                materiales completos incluidos.
              </p>
            </div>
            <Link
              href="/cursos/inscripcion?curso=iniciacion&modalidad=1&utm_source=web&utm_medium=programa&utm_campaign=iniciacion_costura"
              className="w-full inline-flex items-center justify-center gap-2 py-4 bg-white/10 hover:bg-brand-sand hover:text-brand-charcoal border border-white/20 text-white text-xs font-bold uppercase tracking-widest rounded-sm transition-colors"
            >
              Reservar Cupo Individual (Webpay) <ChevronRight className="w-4 h-4" />
            </Link>
          </div>

          {/* Dúo */}
          <div className="bg-white/5 border border-brand-sand/45 rounded-sm p-8 flex flex-col justify-between space-y-6 relative">
            <span className="absolute top-4 right-4 px-2.5 py-1 rounded-full bg-brand-terracotta text-white text-[9px] font-bold uppercase tracking-widest">
              Ahorran $30.000
            </span>
            <div className="space-y-3">
              <span className="text-[10px] font-bold uppercase tracking-[0.25em] text-brand-sand">2 Estudiantes</span>
              <h3 className="font-serif text-2xl text-white">Modalidad Dúo / Pack 2</h3>
              <p className="font-serif text-4xl font-bold text-brand-sand">$110.000 <span className="text-xs font-sans font-normal text-white/50">CLP (total 2 pers.)</span></p>
              <p className="text-xs text-white/65 leading-relaxed">
                Abierto para venir acompañada con una amiga, tu hija, tu hermana o quien prefieras. Aprender acompañadas
                hace las clases más entretenidas y da mayor confianza.
              </p>
            </div>
            <Link
              href="/cursos/inscripcion?curso=iniciacion&modalidad=2&utm_source=web&utm_medium=programa&utm_campaign=iniciacion_costura"
              className="w-full inline-flex items-center justify-center gap-2 py-4 bg-brand-sand hover:bg-white text-brand-charcoal text-xs font-bold uppercase tracking-widest rounded-sm transition-colors"
            >
              Reservar Cupo Dúo (Webpay) <ChevronRight className="w-4 h-4" />
            </Link>
          </div>
        </div>

        {/* Bloque Directo WhatsApp + Ubicación */}
        <div className="max-w-4xl mx-auto mt-8 bg-white/5 border border-white/10 rounded-sm p-6 sm:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-brand-sand text-xs font-bold uppercase tracking-widest">
              <MapPin className="w-4 h-4" />
              Av. Tabancura 1091, Oficina 319 · Vitacura
            </div>
            <p className="text-xs text-white/65 max-w-xl leading-relaxed">
              ¿Tienes dudas sobre los bloques, quieres coordinar una visita breve para conocer el atelier o consultar por
              tu máquina doméstica? Escríbenos directo por WhatsApp y te ayudamos de inmediato.
            </p>
          </div>
          <a
            href={WHATSAPP_WEB_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="shrink-0 inline-flex items-center justify-center gap-2 px-6 py-4 bg-brand-terracotta hover:bg-[#b56f50] text-white text-xs font-bold uppercase tracking-[0.2em] rounded-sm transition-colors"
          >
            <MessageCircle className="w-4 h-4" />
            Hablar por WhatsApp
          </a>
        </div>
      </section>

      {/* PREGUNTAS FRECUENTES (FAQ SEMÁNTICO) */}
      <section aria-labelledby="faq-heading" className="max-w-4xl mx-auto px-6 md:px-10 py-20">
        <div className="text-center mb-12 space-y-2">
          <p className="text-[10px] uppercase tracking-[0.35em] text-brand-sand font-bold">Preguntas Frecuentes</p>
          <h2 id="faq-heading" className="font-serif text-3xl text-white">
            Todo lo que necesitas saber antes de empezar
          </h2>
        </div>

        <div className="space-y-4">
          {FAQS.map((item, idx) => (
            <div key={idx} className="bg-white/5 border border-white/10 rounded-sm p-6 space-y-2">
              <h3 className="text-sm font-semibold text-white flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-brand-sand shrink-0 mt-0.5" />
                <span>{item.q}</span>
              </h3>
              <p className="text-xs sm:text-sm text-white/65 leading-relaxed pl-6">{item.a}</p>
            </div>
          ))}
        </div>

        {/* Cierre Final con los 2 Botones */}
        <div className="mt-14 pt-10 border-t border-white/10 text-center space-y-5">
          <p className="font-serif text-2xl text-white">¿Lista para comenzar tus clases de costura en Vitacura?</p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3.5">
            <a
              href={WHATSAPP_WEB_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-4 bg-brand-terracotta hover:bg-[#b56f50] text-white font-bold text-xs uppercase tracking-[0.2em] rounded-sm transition-colors"
            >
              <MessageCircle className="w-4 h-4" />
              Consultar por WhatsApp
            </a>
            <Link
              href="/cursos/inscripcion?curso=iniciacion&utm_source=web&utm_medium=programa&utm_campaign=iniciacion_costura"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-4 bg-brand-sand hover:bg-white text-brand-charcoal font-bold text-xs uppercase tracking-[0.2em] rounded-sm transition-colors"
            >
              Reservar Cupo (Webpay)
              <ChevronRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
