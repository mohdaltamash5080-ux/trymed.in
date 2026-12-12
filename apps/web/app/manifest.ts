import type { MetadataRoute } from 'next';
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/', name: 'TRYMED: Medicines. Minutes away.', short_name: 'TRYMED', description: 'Order medicines from licensed pharmacies near you.',
    start_url: '/', scope: '/', display: 'standalone', orientation: 'portrait', lang: 'en-IN', categories: ['medical', 'shopping'],
    background_color: '#FAFAF7', theme_color: '#146C43',
    icons: [
      { src: '/icons/icon-192.png?v=2', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png?v=2', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png?v=2', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'Search medicines', url: '/search', icons: [{ src: '/icons/icon-192.png?v=2', sizes: '192x192' }] },
      { name: 'Upload prescription', url: '/prescriptions/new', icons: [{ src: '/icons/icon-192.png?v=2', sizes: '192x192' }] },
      { name: 'My orders', url: '/orders', icons: [{ src: '/icons/icon-192.png?v=2', sizes: '192x192' }] },
    ],
  };
}
