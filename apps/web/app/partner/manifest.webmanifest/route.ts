export const dynamic = 'force-static';
export function GET() {
  const body = {
    id: '/partner/', name: 'TRYMED Partner', short_name: 'Partner', description: 'Run your pharmacy on TRYMED: orders, inventory and prescriptions.',
    start_url: '/partner/dashboard', scope: '/partner/', display: 'standalone', orientation: 'portrait', lang: 'en-IN', categories: ['medical', 'business'],
    background_color: '#14633C', theme_color: '#146C43',
    icons: [
      { src: '/icons/partner-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/partner-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/partner-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
  return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/manifest+json' } });
}
