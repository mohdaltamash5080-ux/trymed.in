import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site';

// Public pages that are the same for every visitor. Medicine, search and pharmacy pages depend on the visitor's location and are not listed.
const PAGES: { path: string; priority: number }[] = [
  { path: '/', priority: 1 },
  { path: '/categories', priority: 0.7 },
  { path: '/info/about', priority: 0.6 },
  { path: '/info/contact', priority: 0.5 },
  { path: '/info/help-centre', priority: 0.5 },
  { path: '/info/faqs', priority: 0.5 },
  { path: '/info/grievance', priority: 0.3 },
  { path: '/info/refunds', priority: 0.3 },
  { path: '/info/shipping-delivery', priority: 0.3 },
  { path: '/info/prescription-policy', priority: 0.3 },
  { path: '/privacy-policy', priority: 0.3 },
  { path: '/terms', priority: 0.3 },
];

export default function sitemap(): MetadataRoute.Sitemap {
  return PAGES.map((p) => ({ url: SITE_URL + (p.path === '/' ? '/' : p.path), priority: p.priority }));
}
