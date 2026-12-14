'use client';
import { useEffect, useRef, useState } from 'react';
import { loadMaps, MAPS_KEY } from '@/lib/maps';
import { TrackMap } from './TrackMap';

interface P { lat: number; lng: number }
const svgUrl = (svg: string) => 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(svg);
const ICONS = {
  store: svgUrl('<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 36 36"><rect x="3" y="3" width="30" height="30" rx="7" fill="#146C43" stroke="#fff" stroke-width="3"/><path d="M18 10v16M10 18h16" stroke="#fff" stroke-width="4" stroke-linecap="round"/></svg>'),
  home: svgUrl('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40"><circle cx="20" cy="20" r="17" fill="#202420" stroke="#fff" stroke-width="3"/><path d="M12 20.5 20 13l8 7.5M14.5 19v8h11v-8" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>'),
  rider: svgUrl('<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48"><circle cx="24" cy="24" r="21" fill="#E88B32" stroke="#fff" stroke-width="3"/><g transform="translate(11 11)" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18.5" cy="17.5" r="3.5"/><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="15" cy="5" r="1"/><path d="M12 17.5V14l-3-3 4-3 2 3h2"/></g></svg>'),
};

/**
 * A real street map shown only while an order is on its way: pharmacy, delivery address and the partner, who moves as new
 * positions arrive. If Google Maps cannot load it falls back to the simple schematic view, so tracking never goes blank.
 */
export function LiveMap({ pharmacy, drop, partner, updatedAt }: { pharmacy: P; drop: P; partner?: P | null; updatedAt?: string | null }) {
  const box = useRef<HTMLDivElement>(null);
  const st = useRef<{ g?: any; map?: any; rider?: any; at?: P; raf?: number }>({});
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(MAPS_KEY ? 'loading' : 'error');
  const [now, setNow] = useState(() => Date.now());
  const partnerRef = useRef(partner); partnerRef.current = partner;

  useEffect(() => {
    if (!MAPS_KEY) return; let dead = false;
    (async () => {
      try {
        const g = await loadMaps(); if (dead || !box.current) return;
        const { Map } = await g.maps.importLibrary('maps'); const { Marker } = await g.maps.importLibrary('marker');
        const map = new Map(box.current, { center: drop, zoom: 14, disableDefaultUI: true, zoomControl: true, gestureHandling: 'cooperative', clickableIcons: false });
        new Marker({ map, position: pharmacy, icon: { url: ICONS.store, scaledSize: new g.maps.Size(32, 32) }, title: 'Pharmacy' });
        new Marker({ map, position: drop, icon: { url: ICONS.home, scaledSize: new g.maps.Size(36, 36) }, title: 'Your address' });
        const p0 = partnerRef.current; const rider = p0 ? new Marker({ map, position: p0, icon: { url: ICONS.rider, scaledSize: new g.maps.Size(44, 44) }, title: 'Delivery partner', zIndex: 10 }) : undefined;
        st.current = { g, map, rider, at: p0 ?? undefined };
        const fit = () => { const b = new g.maps.LatLngBounds(); [pharmacy, drop, ...(partnerRef.current ? [partnerRef.current] : [])].forEach((p) => b.extend(p)); map.fitBounds(b, 48); };
        fit();
        // The route is requested once. If that is not available the two places are joined by a dashed line instead.
        let drawn = false;
        try {
          const { DirectionsService } = await g.maps.importLibrary('routes');
          const res = await new DirectionsService().route({ origin: pharmacy, destination: drop, travelMode: 'DRIVING' });
          const path = res?.routes?.[0]?.overview_path;
          if (path?.length && !dead) { new g.maps.Polyline({ map, path, strokeColor: '#146C43', strokeOpacity: 0.85, strokeWeight: 4 }); drawn = true; }
        } catch { /* route not available */ }
        if (!drawn && !dead) new g.maps.Polyline({ map, path: [pharmacy, drop], strokeOpacity: 0, icons: [{ icon: { path: 'M 0,-1 0,1', strokeOpacity: 0.9, strokeColor: '#146C43', scale: 3 }, offset: '0', repeat: '14px' }] });
        if (!dead) setStatus('ready');
      } catch { if (!dead) setStatus('error'); }
    })();
    return () => { dead = true; if (st.current.raf) cancelAnimationFrame(st.current.raf); st.current = {}; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Slide the partner marker to each new position instead of jumping.
  useEffect(() => {
    const s = st.current; if (status !== 'ready' || !partner || !s.g || !s.map) return;
    if (!s.rider) { s.rider = new s.g.maps.Marker({ map: s.map, position: partner, icon: { url: ICONS.rider, scaledSize: new s.g.maps.Size(44, 44) }, title: 'Delivery partner', zIndex: 10 }); s.at = partner; return; }
    const from = s.at ?? partner, to = partner, t0 = performance.now(), ms = 1000;
    if (s.raf) cancelAnimationFrame(s.raf);
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / ms); const cur = { lat: from.lat + (to.lat - from.lat) * k, lng: from.lng + (to.lng - from.lng) * k };
      s.rider.setPosition(cur); s.at = cur; if (k < 1) s.raf = requestAnimationFrame(step);
    };
    s.raf = requestAnimationFrame(step);
    const b = s.map.getBounds?.(); if (b && !b.contains(to)) { const nb = new s.g.maps.LatLngBounds(); [pharmacy, drop, to].forEach((p) => nb.extend(p)); s.map.fitBounds(nb, 48); }
  }, [partner?.lat, partner?.lng, status]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 5000); return () => clearInterval(t); }, []);
  if (status === 'error') return <TrackMap pharmacy={pharmacy} drop={drop} partner={partner} />;
  const secs = updatedAt ? Math.max(0, Math.round((now - new Date(updatedAt).getTime()) / 1000)) : null;
  const stale = secs != null && secs > 120;
  return (
    <figure>
      <div ref={box} className="h-64 w-full overflow-hidden rounded border border-line bg-brand-mint" role="img" aria-label="Map showing the pharmacy, your address and your delivery partner" data-testid="live-map" />
      <figcaption className={`mt-1 text-xs ${stale ? 'font-semibold text-danger' : 'text-muted'}`}>
        {secs == null ? 'Waiting for the partner’s location.' : stale ? 'The partner’s location has not updated for a while. It may be a weak signal.' : `Partner’s position updated ${secs < 10 ? 'just now' : `${secs} seconds ago`}. The line is the usual road route, not the partner’s exact path.`}
      </figcaption>
    </figure>
  );
}
