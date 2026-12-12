/** Google Maps JavaScript API loader. The key is public by design: restrict it to your website addresses in Google Cloud. */
export const MAPS_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || '';

let loading: Promise<any> | null = null;
export function loadMaps(): Promise<any> {
  if (typeof window === 'undefined') return Promise.reject(new Error('no window'));
  const w = window as any;
  if (w.google?.maps?.importLibrary) return Promise.resolve(w.google);
  if (!MAPS_KEY) return Promise.reject(new Error('Maps is not set up yet'));
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      w.__trymedMapsReady = () => resolve(w.google);
      const s = document.createElement('script');
      s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(MAPS_KEY)}&v=weekly&loading=async&language=en&region=IN&callback=__trymedMapsReady`;
      s.async = true; s.onerror = () => { loading = null; reject(new Error('Could not load the map. Check your internet connection.')); };
      document.head.appendChild(s);
    });
  }
  return loading;
}

export interface PickedPlace { lat: number; lng: number; formatted: string; line: string; locality: string; pincode: string }

/** Reads the pieces TRYMED needs out of a Google geocoding result. */
export function parsePlace(lat: number, lng: number, r: any): PickedPlace {
  const get = (...types: string[]) => (r?.address_components ?? []).find((c: any) => types.some((t) => c.types.includes(t)))?.long_name ?? '';
  const locality = get('sublocality_level_1', 'sublocality', 'neighborhood') || get('locality');
  const pincode = String(get('postal_code')).replace(/\D/g, '').slice(0, 6);
  const formatted: string = r?.formatted_address ?? '';
  const line = formatted.replace(/,?\s*India$/i, '').replace(new RegExp(',?\\s*' + (pincode || '@@') + '\\s*$'), '');
  return { lat, lng, formatted, line, locality, pincode };
}
