import { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
    return {
        rules: {
            userAgent: '*',
            allow: '/',
            disallow: ['/private/', '/admin/', '/portal/', '/taller/', '/maintenance/', '/pagar/', '/presupuesto/', '/api/'],
        },
        sitemap: 'https://www.elenalacosturera.cl/sitemap.xml',
    };
}
