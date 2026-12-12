interface P { lat: number; lng: number }
/** Schematic position view (no map tiles): relative positions of the pharmacy, the partner and the delivery address. Not to scale. */
export function TrackMap({ pharmacy, drop, partner }: { pharmacy: P; drop: P; partner?: P | null }) {
  const pts = [pharmacy, drop, ...(partner ? [partner] : [])];
  const minLat = Math.min(...pts.map((p) => p.lat)), maxLat = Math.max(...pts.map((p) => p.lat));
  const minLng = Math.min(...pts.map((p) => p.lng)), maxLng = Math.max(...pts.map((p) => p.lng));
  const W = 320, H = 180, pad = 28;
  const sx = (v: number) => pad + ((v - minLng) / Math.max(maxLng - minLng, 1e-4)) * (W - 2 * pad);
  const sy = (v: number) => H - pad - ((v - minLat) / Math.max(maxLat - minLat, 1e-4)) * (H - 2 * pad);
  const a = { x: sx(pharmacy.lng), y: sy(pharmacy.lat) }, b = { x: sx(drop.lng), y: sy(drop.lat) };
  const c = partner ? { x: sx(partner.lng), y: sy(partner.lat) } : null;
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full rounded border border-line bg-brand-mint text-charcoal" role="img" aria-label="Schematic view of the pharmacy, delivery partner and your address">
        <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#146C43" strokeWidth="2" strokeDasharray="5 5" />
        <rect x={a.x - 7} y={a.y - 7} width="14" height="14" fill="#146C43" rx="2" /><text x={a.x} y={a.y + 22} textAnchor="middle" fontSize="11" fill="currentColor">Pharmacy</text>
        <circle cx={b.x} cy={b.y} r="7" fill="currentColor" /><text x={b.x} y={b.y - 12} textAnchor="middle" fontSize="11" fill="currentColor">You</text>
        {c && <><circle cx={c.x} cy={c.y} r="9" fill="#E88B32" stroke="#fff" strokeWidth="2" /><text x={c.x} y={c.y - 14} textAnchor="middle" fontSize="11" fill="currentColor">Partner</text></>}
      </svg>
      <figcaption className="mt-1 text-xs text-muted">Schematic view, not to scale. It is not a street map.</figcaption>
    </figure>
  );
}
