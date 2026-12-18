import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{
      userAgent: '*',
      allow: '/',
      // Signed-in, order and staff areas, and the API: nothing here is useful in search results.
      disallow: ['/admin', '/partner', '/delivery', '/cart', '/checkout', '/account', '/orders', '/prescriptions', '/login', '/mfa', '/notifications', '/settings', '/support', '/callback', '/api/'],
    }],
    sitemap: SITE_URL + '/sitemap.xml',
    host: SITE_URL,
  };
}
