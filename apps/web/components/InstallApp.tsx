'use client';
import { Download } from 'lucide-react';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';

/** "Install app" for the web app: native prompt on Android/desktop Chrome, instructions on iPhone. Hidden once installed. */
export function InstallApp({ tone = 'dark' }: { tone?: 'dark' | 'light' }) {
  const path = usePathname();
  const label = path.startsWith('/partner') ? 'Install the TRYMED Partner app' : path.startsWith('/delivery') ? 'Install the TRYMED Delivery app' : 'Install the TRYMED app';
  const light = tone === 'light';
  const [evt, setEvt] = useState<any>(null); const [ios, setIos] = useState(false); const [installed, setInstalled] = useState(false); const [help, setHelp] = useState(false);
  useEffect(() => {
    setInstalled(window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true);
    setIos(/iphone|ipad|ipod/i.test(navigator.userAgent));
    const on = (e: Event) => { e.preventDefault(); setEvt(e); }; window.addEventListener('beforeinstallprompt', on);
    const done = () => setInstalled(true); window.addEventListener('appinstalled', done);
    return () => { window.removeEventListener('beforeinstallprompt', on); window.removeEventListener('appinstalled', done); };
  }, []);
  if (installed || (!evt && !ios)) return null;
  return (
    <div>
      <button className={`inline-flex items-center gap-2 rounded border px-3 py-2 text-sm font-semibold ${light ? 'border-brand text-brand hover:bg-brand-mint' : 'border-white/30 text-white hover:bg-white/10'}`} onClick={async () => { if (evt) { evt.prompt(); await evt.userChoice; setEvt(null); } else setHelp((v) => !v); }}><Download size={16} aria-hidden /> {label}</button>
      {help && <p role="note" className={`mt-2 text-xs ${light ? 'text-muted' : 'text-white/80'}`}>On iPhone: tap the Share button in Safari, then "Add to Home Screen".</p>}
    </div>
  );
}
