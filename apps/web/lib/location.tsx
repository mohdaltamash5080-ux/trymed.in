'use client';
import { createContext, useCallback, useContext, useEffect, useState, ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { api, NearbyResult } from './api';

/** `addressId` and `name` are set when the customer picked one of their saved addresses ('Home', 'Work' or 'Other'). */
export interface Loc { label: string; lat: number; lng: number; addressId?: string; name?: string }
interface Ctx {
  loc: Loc | null; nearby: NearbyResult | null; loading: boolean; modalOpen: boolean;
  setModalOpen(v: boolean): void; setLoc(l: Loc): void; etaMinutes: number | null; storesClosed: boolean;
  /** True right after the customer picked a location, until the nearest-pharmacy popup is closed. */
  announce: boolean; dismissAnnounce(): void; nearbyFor: string | null;
}
const LocationCtx = createContext<Ctx>(null as any);
export const useLocation = () => useContext(LocationCtx);
const KEY = 'trymed.location';
// Only prompt for a location on pages that show location-dependent results.
const NEEDS_LOCATION = /^(\/|\/search|\/pharmacies|\/categories|\/medicine\/.*|\/cart)$/;

export function LocationProvider({ children }: { children: ReactNode }) {
  const [loc, setLocState] = useState<Loc | null>(null);
  const [nearby, setNearby] = useState<NearbyResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [announce, setAnnounce] = useState(false); const [nearbyFor, setNearbyFor] = useState<string | null>(null);
  const pathname = usePathname();

  useEffect(() => {
    const ask = NEEDS_LOCATION.test(pathname);
    try { const s = localStorage.getItem(KEY); if (s) setLocState(JSON.parse(s)); else if (ask) setModalOpen(true); } catch { if (ask) setModalOpen(true); }
  }, [pathname]);

  useEffect(() => {
    if (!loc) return;
    let cancelled = false;
    setLoading(true);
    api<NearbyResult>(`/pharmacies/nearby?lat=${loc.lat}&lng=${loc.lng}`)
      .then((r) => { if (!cancelled) { setNearby(r); setNearbyFor(`${loc.lat},${loc.lng}`); } })
      .catch(() => !cancelled && setNearby({ serviceable: false, message: 'Could not check pharmacies right now. Please try again.', pharmacies: [] }))
      .finally(() => !cancelled && setLoading(false));
    return () => { cancelled = true; };
  }, [loc]);

  const setLoc = useCallback((l: Loc) => {
    setLocState(l); setAnnounce(true);
    try { localStorage.setItem(KEY, JSON.stringify(l)); } catch {}
    setModalOpen(false);
  }, []);

  const open = nearby?.pharmacies.filter((p) => p.openNow) ?? [];
  const etaMinutes = nearby?.serviceable && open.length ? Math.min(...open.map((p) => p.estimatedDeliveryMinutes)) : null;

  // Pharmacies deliver here but none is open now.
  const storesClosed = !!nearby && nearby.pharmacies.length > 0 && open.length === 0;
  return <LocationCtx.Provider value={{ loc, nearby, loading, modalOpen, setModalOpen, setLoc, etaMinutes, storesClosed, announce, dismissAnnounce: () => setAnnounce(false), nearbyFor }}>{children}</LocationCtx.Provider>;
}
