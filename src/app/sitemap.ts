import { MetadataRoute } from 'next';

export default function sitemap(): MetadataRoute.Sitemap {
    const baseUrl = 'https://www.elenalacosturera.cl';
    const lastModified = new Date('2026-12-23T00:00:00.000Z');
    const communes = [
        'vitacura',
        'las-condes',
        'lo-barnechea',
        'providencia',
        'la-reina',
        'nunoa',
        'chicureo',
        'maipu',
        'la-florida',
        'penalolen',
        'san-miguel',
        'huechuraba',
    ];
    const costurasSectors = [
        'vitacura',
        'las-condes',
        'lo-barnechea',
        'la-dehesa',
        'los-trapenses',
        'el-huinganal',
        'el-golf',
        'san-carlos-de-apoquindo',
        'san-damian',
        'los-dominicos',
        'santa-maria-de-manquehue',
        'lo-curro',
    ];
    const sastreriaComunas = [
        'vitacura',
        'las-condes',
        'lo-barnechea',
        'la-dehesa',
        'el-golf',
        'sanhattan',
        'san-carlos-de-apoquindo',
    ];

    const staticRoutes: MetadataRoute.Sitemap = [
        {
            url: baseUrl,
            lastModified,
            changeFrequency: 'monthly',
            priority: 1,
        },
        {
            url: `${baseUrl}/agenda`,
            lastModified,
            changeFrequency: 'weekly',
            priority: 0.9,
        },
        {
            url: `${baseUrl}/novias`,
            lastModified,
            changeFrequency: 'weekly',
            priority: 0.95,
        },
        {
            url: `${baseUrl}/sastreria`,
            lastModified,
            changeFrequency: 'weekly',
            priority: 0.9,
        },
        {
            url: `${baseUrl}/costuras`,
            lastModified,
            changeFrequency: 'weekly',
            priority: 0.85,
        },
        {
            url: `${baseUrl}/precios`,
            lastModified,
            changeFrequency: 'weekly',
            priority: 0.95,
        },
        {
            url: `${baseUrl}/costuras/catalogo-completo`,
            lastModified,
            changeFrequency: 'weekly',
            priority: 0.95,
        },
        {
            url: `${baseUrl}/restauracion`,
            lastModified,
            changeFrequency: 'monthly',
            priority: 0.8,
        },
        {
            url: `${baseUrl}/graduacion`,
            lastModified,
            changeFrequency: 'monthly',
            priority: 0.85,
        },
        {
            url: `${baseUrl}/graduacion/registro-exclusividad`,
            lastModified,
            changeFrequency: 'monthly',
            priority: 0.8,
        },
        {
            url: `${baseUrl}/opiniones`,
            lastModified,
            changeFrequency: 'monthly',
            priority: 0.7,
        },
        {
            url: `${baseUrl}/portafolio`,
            lastModified,
            changeFrequency: 'weekly',
            priority: 0.9,
        },
        {
            url: `${baseUrl}/portafolio/novias/sofia-tres-vestidos-matrimonio-las-condes`,
            lastModified,
            changeFrequency: 'monthly',
            priority: 0.95,
        },
        {
            url: `${baseUrl}/cursos/iniciacion`,
            lastModified: new Date('2026-12-28T00:00:00.000Z'),
            changeFrequency: 'weekly',
            priority: 0.95,
        },
        {
            url: `${baseUrl}/faq`,
            lastModified,
            changeFrequency: 'monthly',
            priority: 0.7,
        },
        {
            url: `${baseUrl}/registro`,
            lastModified,
            changeFrequency: 'monthly',
            priority: 0.5,
        },
        {
            url: `${baseUrl}/cursos`,
            lastModified,
            changeFrequency: 'weekly',
            priority: 0.9,
        },
    ];

    // Generar dinámicamente las páginas satélite para cada comuna/sector
    const dynamicRoutes: MetadataRoute.Sitemap = [];

    communes.forEach(commune => {
        // 1. Ruta de Graduación por Comuna
        dynamicRoutes.push({
            url: `${baseUrl}/graduacion/${commune}`,
            lastModified,
            changeFrequency: 'weekly',
            priority: 0.75,
        });

        // 2. Ruta de Novias por Comuna
        dynamicRoutes.push({
            url: `${baseUrl}/novias/${commune}`,
            lastModified,
            changeFrequency: 'weekly',
            priority: 0.8,
        });
    });

    costurasSectors.forEach(sector => {
        // 3. Ruta de Costuras por Sector Premium
        dynamicRoutes.push({
            url: `${baseUrl}/costuras/${sector}`,
            lastModified,
            changeFrequency: 'weekly',
            priority: 0.9, // Máxima prioridad por la alta transaccionalidad local
        });
    });

    sastreriaComunas.forEach(comuna => {
        // 4. Ruta de Sastrería a Medida por Comuna/Sector
        dynamicRoutes.push({
            url: `${baseUrl}/sastreria/${comuna}`,
            lastModified,
            changeFrequency: 'weekly',
            priority: 0.85,
        });
    });

    return [...staticRoutes, ...dynamicRoutes];
}
