'use client';
import { Download } from 'lucide-react';
import { useEffect, useState } from 'react';

/** "Install app" for the web app: native prompt on Android/desktop Chrome, instructions on iPhone. Hidden once installed. */
export function InstallApp() {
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
      <button className="inline-flex items-center gap-2 rounded border border-white/30 px-3 py-2 text-sm font-semibold text-white hover:bg-white/10" onClick={async () => { if (evt) { evt.prompt(); await evt.userChoice; setEvt(null); } else setHelp((v) => !v); }}><Download size={16} aria-hidden /> Install the TRYMED app</button>
      {help && <p role="note" className="mt-2 text-xs text-white/80">On iPhone: tap the Share button in Safari, then "Add to Home Screen".</p>}
    </div>
  );
}
