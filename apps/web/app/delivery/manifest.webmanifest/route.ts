export const dynamic = 'force-static';
export function GET() {
  const body = {
    id: '/delivery/', name: 'TRYMED Delivery', short_name: 'Delivery', description: 'Accept and deliver medicine orders for TRYMED.',
    start_url: '/delivery', scope: '/delivery/', display: 'standalone', orientation: 'portrait', lang: 'en-IN', categories: ['medical', 'business'],
    background_color: '#14633C', theme_color: '#146C43',
    icons: [
      { src: '/icons/delivery-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/delivery-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/delivery-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
  return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/manifest+json' } });
}
