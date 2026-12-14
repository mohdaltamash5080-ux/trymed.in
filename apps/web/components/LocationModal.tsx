'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Briefcase, ChevronRight, Crosshair, Hash, Home, MapPin, MoreVertical } from 'lucide-react';
import { useLocation } from '@/lib/location';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';
import { loadMaps, MAPS_KEY, parsePlace, PickedPlace } from '@/lib/maps';
import { MapPicker } from './MapPicker';

interface Addr { id: string; label: 'home' | 'work' | 'other'; line1: string; line2?: string | null; locality?: string | null; pincode: string; isDefault: boolean; lat: number | null; lng: number | null }
const NAME = { home: 'Home', work: 'Work', other: 'Other' } as const;
const ICON = { home: Home, work: Briefcase, other: MapPin } as const;
const fullLine = (a: Addr) => [a.line1, a.line2].filter(Boolean).join(', ');

/**
 * Full-screen "Select location" on phones, a card on larger screens: use the current location, add a new address on the map,
 * or pick one of the saved addresses. Choosing a saved address makes it the delivery location everywhere.
 */
export function LocationModal() {
  const { modalOpen, setModalOpen, setLoc, loc } = useLocation();
  const { user } = useAuth();
  const [view, setView] = useState<'home' | 'save'>('home');
  const [pin, setPin] = useState(''); const [pinOpen, setPinOpen] = useState(false);
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const [mapOpen, setMapOpen] = useState(false);
  const [addrs, setAddrs] = useState<Addr[] | null>(null); const [menu, setMenu] = useState<string | null>(null);
  const [picked, setPicked] = useState<PickedPlace | null>(null);
  const [editing, setEditing] = useState<Addr | null>(null);
  const [form, setForm] = useState({ label: 'home' as Addr['label'], flat: '', line1: '', landmark: '', pincode: '' });

  const load = useCallback(() => (user ? api<Addr[]>('/addresses').then(setAddrs).catch(() => setAddrs([])) : Promise.resolve(setAddrs(null))), [user]);
  useEffect(() => { if (modalOpen) { setView('home'); setError(''); setMenu(null); load(); } }, [modalOpen, load]);
  if (!modalOpen) return null;

  const close = () => setModalOpen(false);
  const useAddress = (a: Addr) => {
    if (a.lat == null || a.lng == null) return setError('This address has no map pin, so it cannot be used for delivery. Add it again with a pin.');
    setLoc({ label: [a.line1, a.line2].filter(Boolean).join(', '), lat: a.lat, lng: a.lng, addressId: a.id, name: NAME[a.label] });
  };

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
      () => { setBusy(false); setError('Location permission was denied. Pick a place on the map or enter your PIN code instead.'); },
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

  // After the pin is placed: a signed-in customer saves it as an address, anyone else just uses it.
  const onPicked = (p: PickedPlace) => {
    setMapOpen(false);
    if (!user) return setLoc({ label: p.locality || p.line.split(',')[0] || 'Pinned location', lat: p.lat, lng: p.lng });
    if (editing) { setPicked(p); setForm((f) => ({ ...f, line1: p.line || f.line1, pincode: p.pincode || f.pincode })); setView('save'); return; }
    setPicked(p); setForm({ label: addrs?.some((a) => a.label === 'home') ? (addrs.some((a) => a.label === 'work') ? 'other' : 'work') : 'home', flat: '', line1: p.line, landmark: '', pincode: p.pincode }); setError(''); setView('save');
  };
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); if (!picked && !editing) return; setError(''); setBusy(true);
    try {
      const line1 = [form.flat.trim(), form.line1.trim()].filter(Boolean).join(', ').slice(0, 200);
      if (editing) {
        const body: any = { label: form.label, line1, ...(form.landmark.trim() ? { line2: form.landmark.trim().slice(0, 200) } : {}), pincode: form.pincode };
        const loc0 = picked ?? (editing.lat != null && editing.lng != null ? { lat: editing.lat, lng: editing.lng, locality: editing.locality ?? '' } : null);
        if (picked) { body.lat = picked.lat; body.lng = picked.lng; } if (loc0?.locality) body.locality = loc0.locality; else if (editing.locality) body.locality = editing.locality;
        const upd = await api<Addr>(`/addresses/${editing.id}`, { method: 'PATCH', body: JSON.stringify(body) });
        const wasSelected = loc?.addressId === editing.id; setEditing(null); setPicked(null); setView('home'); await load();
        if (wasSelected) useAddress(upd);
        return;
      }
      const a = await api<Addr>('/addresses', { method: 'POST', body: JSON.stringify({ label: form.label, line1, ...(form.landmark.trim() ? { line2: form.landmark.trim().slice(0, 200) } : {}), ...(picked!.locality ? { locality: picked!.locality } : {}), pincode: form.pincode, lat: picked!.lat, lng: picked!.lng }) });
      useAddress(a);
    } catch (err: any) { setError(err.message); } finally { setBusy(false); }
  };

  const startEdit = (a: Addr) => {
    setMenu(null); setError(''); setEditing(a); setPicked(a.lat != null && a.lng != null ? { lat: a.lat, lng: a.lng, formatted: a.line1, line: a.line1, locality: a.locality ?? '', pincode: a.pincode } : null);
    setForm({ label: a.label, flat: '', line1: a.line1, landmark: a.line2 ?? '', pincode: a.pincode }); setView('save');
  };
  const makeDefault = async (a: Addr) => { setMenu(null); try { await api(`/addresses/${a.id}/default`, { method: 'POST' }); await load(); } catch (e: any) { setError(e.message); } };
  const remove = async (a: Addr) => {
    setMenu(null); if (!confirm(`Remove your ${NAME[a.label]} address?`)) return;
    try { await api(`/addresses/${a.id}`, { method: 'DELETE' }); if (loc?.addressId === a.id) setLoc({ label: loc.label, lat: loc.lat, lng: loc.lng }); await load(); } catch (e: any) { setError(e.message); }
  };

  const row = 'flex w-full items-center gap-3 rounded border border-line bg-white px-3 py-3 text-left transition-colors hover:bg-brand-mint disabled:opacity-60';
  return (
    <div className="fixed inset-0 z-50 bg-white sm:flex sm:items-start sm:justify-center sm:bg-black/40 sm:p-4 sm:pt-16" role="dialog" aria-modal="true" aria-labelledby="loc-title">
      <div className="sheet-in flex h-full w-full flex-col overflow-y-auto bg-white sm:h-auto sm:max-h-[85vh] sm:max-w-md sm:rounded sm:shadow-xl">
        <div className="sticky top-0 z-10 flex items-center gap-3 border-b border-line bg-white px-4 py-3">
          {(loc || view === 'save') ? <button className="btn-ghost h-9 w-9 !px-0" onClick={view === 'save' ? () => { setView('home'); setEditing(null); } : close} aria-label={view === 'save' ? 'Back' : 'Close'}><ArrowLeft size={20} /></button> : <span className="w-1" />}
          <h2 id="loc-title" className="text-base font-bold">{view === 'save' ? (editing ? 'Edit address' : 'Save address') : 'Select location'}</h2>
        </div>

        {view === 'home' ? (
          <div className="space-y-3 p-4">
            <p className="text-sm text-muted">We show pharmacies that can deliver to you.</p>
            <button className={row} onClick={gps} disabled={busy}><Crosshair size={20} className="shrink-0 text-brand" aria-hidden /><span className="flex-1"><b className="block text-sm text-brand-dark">Use my current location</b><span className="text-xs text-muted">{busy ? 'Finding you…' : 'Uses your phone’s location for accurate delivery'}</span></span></button>
            {MAPS_KEY && <button className={row} onClick={() => setMapOpen(true)}><MapPin size={20} className="shrink-0 text-brand" aria-hidden /><span className="flex-1"><b className="block text-sm text-brand-dark">{user ? 'Add new address' : 'Choose on map'}</b><span className="text-xs text-muted">Search or drag the pin to your doorstep</span></span><ChevronRight size={18} className="text-muted" aria-hidden /></button>}
            <button className={row} onClick={() => setPinOpen(!pinOpen)} aria-expanded={pinOpen}><Hash size={20} className="shrink-0 text-brand" aria-hidden /><span className="flex-1"><b className="block text-sm text-brand-dark">Enter PIN code</b><span className="text-xs text-muted">If you only know your area</span></span><ChevronRight size={18} className={`text-muted transition-transform ${pinOpen ? 'rotate-90' : ''}`} aria-hidden /></button>
            {pinOpen && (
              <form onSubmit={byPin} className="flex gap-2">
                <label className="sr-only" htmlFor="pin">PIN code</label>
                <input id="pin" className="input" inputMode="numeric" maxLength={6} placeholder="e.g. 110025" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} autoFocus />
                <button className="btn-outline" disabled={busy}>Check</button>
              </form>)}
            {error && <p role="alert" className="text-sm text-danger">{error}</p>}
            {!MAPS_KEY && <p className="flex items-center gap-1.5 text-xs text-muted"><MapPin size={12} /> Map selection is not switched on yet.</p>}

            <h3 className="pt-3 text-sm font-bold">Saved addresses</h3>
            {!user ? <p className="rounded border border-dashed border-line p-3 text-sm text-muted"><Link href="/login" onClick={close} className="font-semibold text-brand hover:underline">Log in</Link> to save addresses and pick them here in one tap.</p>
              : addrs === null ? <div className="skeleton h-20" />
              : addrs.length === 0 ? <p className="rounded border border-dashed border-line p-3 text-sm text-muted">No saved addresses yet. Use “Add new address” to save your home or work.</p>
              : (
                <ul className="divide-y divide-line rounded border border-line" data-testid="saved-addresses">
                  {addrs.map((a) => { const Icon = ICON[a.label]; const selected = loc?.addressId === a.id; return (
                    <li key={a.id} className="relative flex items-start gap-3 p-3">
                      <button className="flex min-w-0 flex-1 items-start gap-3 text-left" onClick={() => useAddress(a)} aria-label={`Deliver to ${NAME[a.label]}: ${fullLine(a)}`}>
                        <Icon size={20} className="mt-0.5 shrink-0 text-brand" aria-hidden />
                        <span className="min-w-0">
                          <span className="flex flex-wrap items-center gap-1.5 text-sm font-bold">{NAME[a.label]}
                            {selected && <span className="ok-pop rounded bg-brand-mint px-1.5 py-0.5 text-[11px] font-semibold text-brand">Selected</span>}
                            {a.isDefault && !selected && <span className="rounded bg-black/5 px-1.5 py-0.5 text-[11px] font-semibold text-muted">Default</span>}</span>
                          <span className="mt-0.5 line-clamp-2 text-xs text-muted">{fullLine(a)}{a.locality ? `, ${a.locality}` : ''}</span>
                          {a.lat == null && <span className="mt-0.5 block text-xs text-danger">No map pin: add it again with a pin to use it.</span>}
                        </span>
                      </button>
                      <button className="btn-ghost h-8 w-8 shrink-0 !px-0" aria-label={`More options for ${NAME[a.label]}`} aria-haspopup="menu" aria-expanded={menu === a.id} onClick={() => setMenu(menu === a.id ? null : a.id)}><MoreVertical size={18} /></button>
                      {menu === a.id && (
                        <div role="menu" className="absolute right-2 top-10 z-10 w-40 rounded border border-line bg-white py-1 text-sm shadow-lg">
                          <button role="menuitem" className="block w-full px-3 py-2 text-left hover:bg-brand-mint" onClick={() => startEdit(a)}>Edit</button>
                          {!a.isDefault && <button role="menuitem" className="block w-full px-3 py-2 text-left hover:bg-brand-mint" onClick={() => makeDefault(a)}>Make default</button>}
                          <button role="menuitem" className="block w-full px-3 py-2 text-left text-danger hover:bg-danger/5" onClick={() => remove(a)}>Delete</button>
                        </div>)}
                    </li>); })}
                </ul>)}
          </div>
        ) : (
          <form onSubmit={save} className="space-y-3 p-4">
            <p className="flex items-start gap-2 rounded border border-line bg-brand-mint p-3 text-sm"><MapPin size={18} className="mt-0.5 shrink-0 text-brand" aria-hidden /><span><b className="block">{picked?.locality || 'Pinned location'}</b><span className="text-xs text-muted">{picked?.line}</span></span></p>
            <div role="radiogroup" aria-label="Address type" className="flex gap-2">{(['home', 'work', 'other'] as const).map((l) => (
              <button key={l} type="button" role="radio" aria-checked={form.label === l} onClick={() => setForm({ ...form, label: l })} className={`flex flex-1 items-center justify-center gap-1.5 rounded border px-3 py-2 text-sm ${form.label === l ? 'border-brand bg-brand-mint font-semibold text-brand-dark' : 'border-line'}`}>{(() => { const I = ICON[l]; return <I size={16} aria-hidden />; })()}{NAME[l]}</button>))}</div>
            <div><label htmlFor="sa-flat" className="text-sm font-medium">Flat, house or floor</label><input id="sa-flat" className="input mt-1" value={form.flat} onChange={(e) => setForm({ ...form, flat: e.target.value })} placeholder="e.g. D-82, second floor" maxLength={80} autoFocus /></div>
            <div><label htmlFor="sa-line" className="text-sm font-medium">Street and area</label><input id="sa-line" className="input mt-1" value={form.line1} onChange={(e) => setForm({ ...form, line1: e.target.value })} required minLength={3} maxLength={160} /></div>
            <div><label htmlFor="sa-lm" className="text-sm font-medium">Landmark <span className="font-normal text-muted">(optional)</span></label><input id="sa-lm" className="input mt-1" value={form.landmark} onChange={(e) => setForm({ ...form, landmark: e.target.value })} placeholder="e.g. Near the green mosque" maxLength={120} /></div>
            <div><label htmlFor="sa-pin" className="text-sm font-medium">PIN code</label><input id="sa-pin" className="input mt-1" inputMode="numeric" maxLength={6} value={form.pincode} onChange={(e) => setForm({ ...form, pincode: e.target.value.replace(/\D/g, '') })} required /></div>
            {error && <p role="alert" className="text-sm text-danger">{error}</p>}
            <button className="btn-primary w-full" disabled={busy || form.line1.trim().length < 3 || form.pincode.length !== 6}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Save and use this address'}</button>
            <button type="button" className="btn-outline w-full" onClick={() => setMapOpen(true)}>Change pin on map</button>
          </form>)}
      </div>
      <MapPicker open={mapOpen} initial={picked ?? loc} onClose={() => setMapOpen(false)} onConfirm={onPicked} />
    </div>
  );
}
