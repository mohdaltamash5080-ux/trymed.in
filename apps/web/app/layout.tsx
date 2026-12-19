import type { Metadata, Viewport } from 'next';
import '@fontsource-variable/inter'; // Inter is served with the site so every device shows the same type, not whatever heavy fallback it has
import './globals.css';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { LocationModal } from '@/components/LocationModal';
import { NearestStorePopup } from '@/components/NearestStorePopup';
import { LocationProvider } from '@/lib/location';
import { CartProvider } from '@/lib/cart';
import { AuthProvider } from '@/lib/auth';
import { PwaRegister } from '@/components/PwaRegister';
import { BottomNav } from '@/components/BottomNav';
import { CartBar } from '@/components/CartBar';
import { ActiveOrderBar } from '@/components/ActiveOrderBar';
import { RatingPrompt } from '@/components/RatingPrompt';
import { ThemeProvider } from '@/lib/theme';
import { Splash } from '@/components/Splash';
import { RequiredMarks } from '@/components/RequiredMarks';

export const metadata: Metadata = {
  metadataBase: new URL('https://trymed.in'), // makes canonical and social-share links absolute
  applicationName: 'TryMed',
  title: { default: 'TryMed — Medicines. Minutes away.', template: '%s · TryMed' },
  description: 'Order medicines and healthcare products from licensed pharmacies near you.',
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'TRYMED', statusBarStyle: 'default' },
  // The ?v= part makes browsers fetch the new logo instead of showing a remembered copy of the old icon.
  icons: { icon: [{ url: '/icons/icon-192.png?v=2', sizes: '192x192', type: 'image/png' }, { url: '/icon.svg?v=2', type: 'image/svg+xml' }], apple: '/icons/apple-touch-icon.png?v=2' },
};
export const viewport: Viewport = { themeColor: '#146C43', width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" suppressHydrationWarning>
      <head>
        {/* Sets the saved or device theme before the page paints, so a dark-mode visitor never sees a white flash. */}
        <script dangerouslySetInnerHTML={{ __html: `(function(){try{if(sessionStorage.getItem('trymed-splash'))document.documentElement.classList.add('no-splash');else sessionStorage.setItem('trymed-splash','1');}catch(e){document.documentElement.classList.add('no-splash');}try{var t=localStorage.getItem('trymed-theme');var d=t==='dark'||(t!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches);if(d){document.documentElement.classList.add('dark');var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute('content','#0F1511');}}catch(e){}})();` }} />
      </head>
      <body className="min-h-screen pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0">
        <Splash />
        <AuthProvider><ThemeProvider><LocationProvider><CartProvider>
          <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-white focus:p-2">Skip to content</a>
          <Header />
          <LocationModal />
          <NearestStorePopup />
          <main id="main" className="mx-auto max-w-7xl px-4 py-5">{children}</main>
          <ActiveOrderBar />
          <RatingPrompt />
          <CartBar />
          <Footer />
          <BottomNav />
          <PwaRegister />
          <RequiredMarks />
        </CartProvider></LocationProvider></ThemeProvider></AuthProvider>
      </body>
    </html>
  );
}
