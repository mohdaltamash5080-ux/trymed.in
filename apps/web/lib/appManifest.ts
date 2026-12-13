/** Web app manifests for the three installable apps. On a dedicated address (partner.… or delivery.…) the app owns the whole address; on the main address the partner and delivery apps live under /partner and /delivery. */
export type AppKind = 'customer' | 'partner' | 'delivery';

export const kindForHost = (host: string | null | undefined): AppKind => {
  const h = (host ?? '').toLowerCase();
  return h.startsWith('partner.') ? 'partner' : h.startsWith('delivery.') ? 'delivery' : 'customer';
};

const BASE = { display: 'standalone', orientation: 'portrait', lang: 'en-IN', background_color: '#14633C', theme_color: '#146C43' };

export function manifestFor(kind: AppKind, host: string | null | undefined) {
  const own = kindForHost(host) === kind; // this app has its own address
  if (kind === 'customer') {
    return { ...BASE, id: '/', name: 'TRYMED: Medicines. Minutes away.', short_name: 'TRYMED', description: 'Order medicines from licensed pharmacies near you.', start_url: '/', scope: '/', categories: ['medical', 'shopping'],
      icons: [{ src: '/icons/icon-192.png?v=2', sizes: '192x192', type: 'image/png', purpose: 'any' }, { src: '/icons/icon-512.png?v=2', sizes: '512x512', type: 'image/png', purpose: 'any' }, { src: '/icons/maskable-512.png?v=2', sizes: '512x512', type: 'image/png', purpose: 'maskable' }],
      shortcuts: [{ name: 'Search medicines', url: '/search' }, { name: 'Upload prescription', url: '/prescriptions/new' }, { name: 'My orders', url: '/orders' }] };
  }
  const p = kind === 'partner';
  return { ...BASE, id: own ? '/' : `/${kind}/`, scope: own ? '/' : `/${kind}/`, start_url: p ? '/partner/dashboard' : '/delivery', categories: ['medical', 'business'],
    name: p ? 'TRYMED Partner' : 'TRYMED Delivery', short_name: p ? 'Partner' : 'Delivery',
    description: p ? 'Run your pharmacy on TRYMED: orders, inventory and prescriptions.' : 'Accept and deliver medicine orders for TRYMED.',
    icons: [{ src: `/icons/${kind}-192.png`, sizes: '192x192', type: 'image/png', purpose: 'any' }, { src: `/icons/${kind}-512.png`, sizes: '512x512', type: 'image/png', purpose: 'any' }, { src: `/icons/${kind}-maskable-512.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' }] };
}

export const manifestResponse = (kind: AppKind, host: string | null) => new Response(JSON.stringify(manifestFor(kind, host)), { headers: { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'public, max-age=0, must-revalidate' } });
