'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Crosshair, MapPin, Search, X } from 'lucide-react';
import { loadMaps, parsePlace, PickedPlace } from '@/lib/maps';

const DELHI = { lat: 28.6139, lng: 77.209 };
interface Props { open: boolean; title?: string; hint?: string; initial?: { lat: number; lng: number } | null; onClose: () => void; onConfirm: (p: PickedPlace) => void }

/**
 * Pick an exact spot: search an address, tap "Locate me", or drag the map under the fixed pin.
 * The address under the pin is read back (reverse geocoded) so the customer sees what will be saved.
 */
export function MapPicker({ open, title = 'Select delivery location', hint = 'Move the map so the pin is on your exact doorstep.', initial, onClose, onConfirm }: Props) {
  const box = useRef<HTMLDivElement>(null); const map = useRef<any>(null); const gm = useRef<any>(null); const token = useRef<any>(null); const geocodeSeq = useRef(0); const lastCenter = useRef<{ lat: number; lng: number } | null>(null);
  const initialRef = useRef(initial); initialRef.current = initial;   // read when the map opens; a new object from the parent must not rebuild the map
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading'); const [error, setError] = useState('');
  const [place, setPlace] = useState<PickedPlace | null>(null); const [resolving, setResolving] = useState(false);
  const [q, setQ] = useState(''); const [sugg, setSugg] = useState<{ id: string; main: string; secondary: string; ref: any }[]>([]);

  const reverse = useCallback(async () => {
    if (!map.current || !gm.current) return;
    const c = map.current.getCenter(); const lat = c.lat(), lng = c.lng();
    const last = lastCenter.current; if (last && Math.abs(last.lat - lat) < 1e-6 && Math.abs(last.lng - lng) < 1e-6) return;   // the map only resized: same spot, nothing to look up again
    lastCenter.current = { lat, lng }; const seq = ++geocodeSeq.current;
    setResolving(true);
    try {
      const { Geocoder } = gm.current.geocoding;
      const res = await new Geocoder().geocode({ location: { lat, lng } });
      if (seq !== geocodeSeq.current) return;           // a newer drag already replaced this one
      const r = res.results?.[0]; setPlace(r ? parsePlace(lat, lng, r) : { lat, lng, formatted: '', line: '', locality: '', pincode: '' });
    } catch (e: any) { console.warn('Address lookup failed', e?.message || e); if (seq === geocodeSeq.current) setPlace({ lat, lng, formatted: '', line: '', locality: '', pincode: '' }); }
    finally { if (seq === geocodeSeq.current) setResolving(false); }
  }, []);

  useEffect(() => {
    if (!open) return; let off = false; setStatus('loading'); setError(''); setPlace(null); lastCenter.current = null; setQ(''); setSugg([]);
    (async () => {
      try {
        const g = await loadMaps(); if (off || !box.current) return;
        const [{ Map }, places, geocoding] = await Promise.all([g.maps.importLibrary('maps'), g.maps.importLibrary('places'), g.maps.importLibrary('geocoding')]);
        gm.current = { places, geocoding }; token.current = new places.AutocompleteSessionToken();
        map.current = new Map(box.current, { center: initialRef.current ?? DELHI, zoom: initialRef.current ? 17 : 13, disableDefaultUI: true, zoomControl: true, gestureHandling: 'greedy', clickableIcons: false, keyboardShortcuts: true });
        map.current.addListener('idle', reverse); setStatus('ready');
      } catch (e: any) { if (!off) { setStatus('error'); setError(e.message || 'The map could not be loaded.'); } }
    })();
    return () => { off = true; map.current = null; };
  }, [open, reverse]);

  // Address search with suggestions (India only), delayed a little so each keystroke is not a request.
  useEffect(() => {
    if (status !== 'ready' || q.trim().length < 3) { setSugg([]); return; }
    const t = setTimeout(async () => {
      try {
        const { AutocompleteSuggestion } = gm.current.places; const c = map.current?.getCenter();
        const r = await AutocompleteSuggestion.fetchAutocompleteSuggestions({ input: q.trim(), includedRegionCodes: ['in'], sessionToken: token.current, ...(c ? { locationBias: { center: { lat: c.lat(), lng: c.lng() }, radius: 30000 } } : {}) });
        setSugg((r.suggestions ?? []).filter((s: any) => s.placePrediction).slice(0, 6).map((s: any) => ({ id: s.placePrediction.placeId, main: s.placePrediction.mainText?.text ?? s.placePrediction.text?.text, secondary: s.placePrediction.secondaryText?.text ?? '', ref: s.placePrediction })));
      } catch (e: any) { setSugg([]); console.warn('Address search failed', e?.message || e); setError('Address search is not working right now. You can still move the map so the pin is on your doorstep.'); }
    }, 300);
    return () => clearTimeout(t);
  }, [q, status]);

  const choose = async (s: { ref: any }) => {
    setSugg([]); setQ('');
    try {
      const pl = s.ref.toPlace(); await pl.fetchFields({ fields: ['location'] });
      token.current = new gm.current.places.AutocompleteSessionToken();   // a new search session starts after a pick
      map.current.setCenter(pl.location); map.current.setZoom(17);
    } catch { setError('Could not open that place. Try another search.'); }
  };
  const locate = () => {
    setError('');
    if (!navigator.geolocation) return setError('Your browser cannot detect your location. Search for your address instead.');
    navigator.geolocation.getCurrentPosition((p) => { map.current?.setCenter({ lat: p.coords.latitude, lng: p.coords.longitude }); map.current?.setZoom(17); },
      () => setError('Location permission was denied. Search for your address instead.'), { enableHighAccuracy: true, timeout: 10000 });
  };
  useEffect(() => { if (!open) return; const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [open, onClose]);
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-white" role="dialog" aria-modal="true" aria-labelledby="mp-title">
      <div className="flex items-center gap-2 border-b border-line p-3">
        <button className="btn-ghost h-9 w-9 !px-0" onClick={onClose} aria-label="Close map"><X size={18} /></button>
        <h2 id="mp-title" className="font-bold">{title}</h2>
      </div>
      <div className="relative z-20 border-b border-line bg-white p-3">
        <label htmlFor="mp-q" className="sr-only">Search for your address, building or area</label>
        <div className="relative"><Search size={16} className="absolute left-3 top-3 text-muted" aria-hidden /><input id="mp-q" className="input pl-9" placeholder="Search for your address, building or area" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" disabled={status !== 'ready'} /></div>
        {sugg.length > 0 && <ul role="listbox" aria-label="Address suggestions" className="absolute inset-x-3 top-full z-30 max-h-64 overflow-auto rounded border border-line bg-white shadow">
          {sugg.map((s) => <li key={s.id} role="option" aria-selected="false"><button type="button" className="flex w-full items-start gap-2 px-3 py-2 text-left text-sm hover:bg-brand-mint" onClick={() => choose(s)}><MapPin size={14} className="mt-1 shrink-0 text-muted" /><span><b>{s.main}</b><br /><span className="text-xs text-muted">{s.secondary}</span></span></button></li>)}
        </ul>}
      </div>
      <div className="relative isolate z-0 flex-1 bg-brand-mint">
        <div ref={box} className="absolute inset-0" aria-label="Map. Drag to move the pin." />
        {status === 'ready' && <>
          <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-full" aria-hidden><MapPin size={40} className="fill-brand text-white drop-shadow" /></div>
          <button type="button" className="btn-outline absolute bottom-3 left-1/2 -translate-x-1/2 shadow" onClick={locate}><Crosshair size={16} /> Locate me</button>
        </>}
        {status === 'loading' && <p className="absolute inset-0 grid place-items-center text-sm text-muted">Loading map…</p>}
        {status === 'error' && <p role="alert" className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-danger">{error}</p>}
      </div>
      <div className="space-y-2 border-t border-line p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">{title}</p>
        <p className="h-[4.5rem] overflow-hidden text-sm" aria-live="polite">{status !== 'ready' ? hint : resolving ? 'Finding the address…' : place?.formatted ? <><b className="inline-flex items-center gap-1"><MapPin size={14} className="text-brand" />{place.locality || place.line.split(',')[0]}</b><br /><span className="text-muted">{place.formatted}</span></> : <span className="text-muted">{hint}</span>}</p>
        {status === 'ready' && error && <p role="alert" className="text-xs text-danger">{error}</p>}
        <button className="btn-primary w-full" disabled={status !== 'ready' || !place || resolving} onClick={() => place && onConfirm(place)}>Confirm location</button>
      </div>
    </div>
  );
}
