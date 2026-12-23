import { Metadata } from 'next';
import CatalogoClient from './CatalogoClient';
import { getCatalog } from '@/app/admin/catalog/actions';

export const revalidate = 60;

export const metadata: Metadata = {
    title: "Catálogo Técnico de 150+ Arreglos y Sastrería | Elena",
    description: "Explora 150+ servicios técnicos de sastrería fina: mangas desde tajalí, basta original, cuero y vestidos de gala en Vitacura y a domicilio.",
    keywords: [
        "arreglos de ropa vitacura",
        "sastreria a domicilio lo barnechea",
        "acortar mangas tajalí la dehesa",
        "basta original jeans las condes",
        "entalle vestidos novia santiago",
        "costurera a domicilio sector oriente",
        "arreglo chaquetas cuero vitacura"
    ],
    openGraph: {
        title: "Catálogo Técnico de 150+ Arreglos y Sastrería | Elena Atelier",
        description: "Inventario técnico oficial con 150+ arreglos de alta sastrería a domicilio en Vitacura, Las Condes, Lo Barnechea y La Dehesa.",
        images: [{ url: '/og/taller.jpg', width: 1200, height: 630, alt: 'Catálogo Técnico de Arreglos Elena Atelier' }],
        url: 'https://www.elenalacosturera.cl/costuras/catalogo-completo',
    },
    twitter: {
        card: 'summary_large_image',
        images: ['/og/taller.jpg'],
    },
    alternates: {
        canonical: 'https://www.elenalacosturera.cl/costuras/catalogo-completo',
    },
};

const jsonLdData = {
    "@context": "https://schema.org",
    "@type": "Service",
    "name": "Elena Atelier — Sastrería y Arreglos Técnicos a Domicilio",
    "provider": {
        "@type": "LocalBusiness",
        "name": "Elena Atelier",
        "image": "https://www.elenalacosturera.cl/hero_seamstress_taller.png",
        "telephone": "+56937667709",
        "address": {
            "@type": "PostalAddress",
            "addressLocality": "Vitacura",
            "addressRegion": "Región Metropolitana",
            "addressCountry": "CL"
        },
        "priceRange": "$$$"
    },
    "areaServed": [
        { "@type": "City", "name": "Vitacura" },
        { "@type": "City", "name": "Las Condes" },
        { "@type": "City", "name": "Lo Barnechea" },
        { "@type": "City", "name": "La Dehesa" },
        { "@type": "City", "name": "Los Trapenses" }
    ],
    "serviceType": "Alta Sastrería y Arreglos de Ropa Técnicos",
    "knowsAbout": [
        "Acortar mangas desde el tajalí u hombro",
        "Basta con conservación de ruedo original en jeans",
        "Entalle de vestidos de fiesta y novia",
        "Modificación de chaquetas de cuero y abrigos pesados",
        "Reconstrucción de pretinas de pantalón",
        "Sastrería artesanal con acabados de fábrica"
    ],
    "hasOfferCatalog": {
        "@type": "OfferCatalog",
        "name": "Catálogo Maestro de Arreglos Elena Atelier",
        "itemListElement": [
            {
                "@type": "OfferCatalog",
                "name": "Chaquetas y Sacos de Traje",
                "description": "Sastrería técnica de hombros, mangas desde tajalí y reemplazo de forros."
            },
            {
                "@type": "OfferCatalog",
                "name": "Pantalones y Jeans",
                "description": "Bastas invisibles, ruedos originales, achique de cintura y tiro."
            },
            {
                "@type": "OfferCatalog",
                "name": "Vestidos de Gala y Novia",
                "description": "Bastas multicapas de tul, corsés estructurados y copas preformadas."
            }
        ]
    }
};

export default async function CatalogoCompletoPage() {
    const dbCatalog = await getCatalog(true);

    return (
        <>
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLdData) }}
            />
            <CatalogoClient
                dbCatalog={dbCatalog}
                badgeText="Catálogo Técnico Oficial — 150+ Servicios"
                titlePrefix="Catálogo Completo de"
                titleHighlight="Sastrería y Arreglos Técnicos"
                subtitleText="Consulta cada intervención técnica de nuestro taller: acorte de mangas desde tajalí, reconstrucción de pretinas, cuero, vestidos multicapas y basta original."
            />
        </>
    );
}
