'use client';
import { useState } from 'react';
import { Crosshair, MapPin, X } from 'lucide-react';
import { useLocation } from '@/lib/location';
import { api } from '@/lib/api';
import { loadMaps, MAPS_KEY, parsePlace } from '@/lib/maps';
import { MapPicker } from './MapPicker';

export function LocationModal() {
  const { modalOpen, setModalOpen, setLoc, loc } = useLocation();
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false); const [mapOpen, setMapOpen] = useState(false);
  if (!modalOpen) return null;

  const gps = () => {
    setError('');
    if (!navigator.geolocation) return setError('Your browser does not support location detection. Enter a PIN code instead.');
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      async (p) => {
        const lat = p.coords.latitude, lng = p.coords.longitude; let label = 'Current location';
        if (MAPS_KEY) {   // turn the position into an area name such as "Shaheen Bagh"; if this fails the position is still used
          try {
            const g = await loadMaps(); const { Geocoder } = await g.maps.importLibrary('geocoding');
            const res = await new Geocoder().geocode({ location: { lat, lng } });
            const r = res.results?.[0]; if (r) { const pl = parsePlace(lat, lng, r); label = pl.locality || pl.line.split(',')[0] || label; }
          } catch { /* keep the generic label */ }
        }
        setBusy(false); setLoc({ label, lat, lng });
      },
      () => { setBusy(false); setError('Location permission was denied. Enter your PIN code instead.'); },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const byPin = async (e: React.FormEvent) => {
    e.preventDefault(); setError('');
    if (!/^[1-9][0-9]{5}$/.test(pin)) return setError('Enter a valid 6-digit PIN code.');
    setBusy(true);
    try {
      const r = await api<any>(`/pharmacies/pincode/${pin}`);
      if (!r.serviceable) setError(r.message);
      else setLoc({ label: `${r.locality ?? 'PIN'} ${pin}`, lat: r.lat, lng: r.lng });
    } catch (err: any) { setError(err.message); } finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-4 pt-24" role="dialog" aria-modal="true" aria-labelledby="loc-title">
      <div className="card w-full max-w-md p-5">
        <div className="flex items-start justify-between">
          <div>
            <h2 id="loc-title" className="text-lg font-bold">Choose delivery location</h2>
            <p className="mt-0.5 text-sm text-muted">We show pharmacies that can deliver to you.</p>
          </div>
          {loc && <button className="btn-ghost h-8 w-8 !px-0" onClick={() => setModalOpen(false)} aria-label="Close"><X size={18} /></button>}
        </div>
        {MAPS_KEY && <button className="btn-primary mt-4 w-full" onClick={() => setMapOpen(true)}><MapPin size={16} /> Choose on map</button>}
        <button className={`${MAPS_KEY ? 'btn-outline mt-2' : 'btn-primary mt-4'} w-full`} onClick={gps} disabled={busy}><Crosshair size={16} /> Use my current location</button>
        <div className="my-4 flex items-center gap-3 text-xs text-muted"><span className="h-px flex-1 bg-line" />OR<span className="h-px flex-1 bg-line" /></div>
        <form onSubmit={byPin} className="flex gap-2">
          <label className="sr-only" htmlFor="pin">PIN code</label>
          <input id="pin" className="input" inputMode="numeric" maxLength={6} placeholder="Enter PIN code (e.g. 110025)" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} />
          <button className="btn-outline" disabled={busy}>Check</button>
        </form>
        {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
        {!MAPS_KEY && <p className="mt-4 flex items-center gap-1.5 text-xs text-muted"><MapPin size={12} /> Map selection is not switched on yet.</p>}
      </div>
      <MapPicker open={mapOpen} initial={loc} onClose={() => setMapOpen(false)} onConfirm={(p) => { setMapOpen(false); setLoc({ label: p.locality || p.line.split(',')[0] || 'Pinned location', lat: p.lat, lng: p.lng }); }} />
    </div>
  );
}
