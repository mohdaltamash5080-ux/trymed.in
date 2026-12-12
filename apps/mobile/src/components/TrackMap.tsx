import Svg, { Circle, Line, Rect, Text as SvgText } from 'react-native-svg';
import { Text, View } from 'react-native';
import { c } from '../theme';

interface P { lat: number; lng: number }
/** Schematic positions (no map tiles): pharmacy, partner, and the delivery address. Not to scale and not a street map. */
export function TrackMap({ pharmacy, drop, partner }: { pharmacy: P; drop: P; partner?: P | null }) {
  const pts = [pharmacy, drop, ...(partner ? [partner] : [])];
  const lat = pts.map((p) => p.lat), lng = pts.map((p) => p.lng); const W = 320, H = 180, pad = 30;
  const sx = (v: number) => pad + ((v - Math.min(...lng)) / Math.max(Math.max(...lng) - Math.min(...lng), 1e-4)) * (W - 2 * pad);
  const sy = (v: number) => H - pad - ((v - Math.min(...lat)) / Math.max(Math.max(...lat) - Math.min(...lat), 1e-4)) * (H - 2 * pad);
  const a = { x: sx(pharmacy.lng), y: sy(pharmacy.lat) }, b = { x: sx(drop.lng), y: sy(drop.lat) }; const m = partner ? { x: sx(partner.lng), y: sy(partner.lat) } : null;
  return (
    <View accessible accessibilityLabel="Schematic view of the pharmacy, delivery partner and your address">
      <Svg viewBox={`0 0 ${W} ${H}`} width="100%" height={180} style={{ backgroundColor: c.mint, borderRadius: 6 }}>
        <Line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={c.green} strokeWidth={2} strokeDasharray="5 5" />
        <Rect x={a.x - 7} y={a.y - 7} width={14} height={14} fill={c.green} rx={2} /><SvgText x={a.x} y={a.y + 22} fontSize={11} fill={c.charcoal} textAnchor="middle">Pharmacy</SvgText>
        <Circle cx={b.x} cy={b.y} r={7} fill={c.charcoal} /><SvgText x={b.x} y={b.y - 12} fontSize={11} fill={c.charcoal} textAnchor="middle">You</SvgText>
        {m && <><Circle cx={m.x} cy={m.y} r={9} fill={c.orange} stroke="#fff" strokeWidth={2} /><SvgText x={m.x} y={m.y - 14} fontSize={11} fill={c.charcoal} textAnchor="middle">Partner</SvgText></>}
      </Svg>
      <Text style={{ fontSize: 11, color: c.muted, marginTop: 4 }}>Schematic view, not to scale. It is not a street map.</Text>
    </View>
  );
}
