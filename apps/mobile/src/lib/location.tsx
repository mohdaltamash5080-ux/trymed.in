import * as Location from 'expo-location';
import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import { api } from './api';
import { plainGet, plainSet } from './storage';

export interface Loc { label: string; lat: number; lng: number }
interface Ctx { loc: Loc | null; ready: boolean; nearby: any | null; loadingNearby: boolean; useDevice(): Promise<string | null>; usePincode(pin: string): Promise<string | null> }
const LocCtx = createContext<Ctx>(null as any);
export const useLocation = () => useContext(LocCtx);

export function LocationProvider({ children }: { children: ReactNode }) {
  const [loc, setLoc] = useState<Loc | null>(null); const [ready, setReady] = useState(false); const [nearby, setNearby] = useState<any>(null); const [loadingNearby, setLoading] = useState(false);
  useEffect(() => { plainGet('location').then((s) => { if (s) setLoc(JSON.parse(s)); }).catch(() => {}).finally(() => setReady(true)); }, []);
  useEffect(() => {
    if (!loc) { setNearby(null); return; }
    let off = false; setLoading(true);
    api(`/pharmacies/nearby?lat=${loc.lat}&lng=${loc.lng}`).then((r) => !off && setNearby(r)).catch(() => !off && setNearby({ serviceable: false, message: 'Could not check pharmacies right now.', pharmacies: [] })).finally(() => !off && setLoading(false));
    return () => { off = true; };
  }, [loc]);
  const save = useCallback((l: Loc) => { setLoc(l); plainSet('location', JSON.stringify(l)).catch(() => {}); }, []);
  const useDevice = useCallback(async () => {
    try {
      const p = await Location.requestForegroundPermissionsAsync(); if (p.status !== 'granted') return 'Location permission was denied. Enter a PIN code instead.';
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }); save({ label: 'Current location', lat: pos.coords.latitude, lng: pos.coords.longitude }); return null;
    } catch { return 'Could not get your location. Enter a PIN code instead.'; }
  }, [save]);
  const usePincode = useCallback(async (pin: string) => {
    if (!/^[1-9][0-9]{5}$/.test(pin)) return 'Enter a valid 6-digit PIN code.';
    try { const r = await api(`/pharmacies/pincode/${pin}`); if (!r.serviceable) return r.message as string; save({ label: `${r.locality ?? 'PIN'} ${pin}`, lat: r.lat, lng: r.lng }); return null; } catch (e: any) { return e.message as string; }
  }, [save]);
  return <LocCtx.Provider value={{ loc, ready, nearby, loadingNearby, useDevice, usePincode }}>{children}</LocCtx.Provider>;
}
