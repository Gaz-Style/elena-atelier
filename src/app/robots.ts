import { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
    return {
        rules: {
            userAgent: '*',
            allow: '/',
            disallow: ['/private/', '/admin/', '/portal/', '/taller/', '/maintenance/', '/pagar/', '/api/'],
        },
        sitemap: 'https://elenalacosturera.cl/sitemap.xml',
    };
}
