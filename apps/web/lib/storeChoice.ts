import { CartItem } from './cart';
import { Medicine, StoreOffer } from './api';

/** "2.7 km", or "450 m" when under a kilometre. */
export const distanceLabel = (m: number | null | undefined) => (m == null ? '' : m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`);

/** A cheaper store is only worth mentioning when it saves at least a rupee. */
const WORTH_SHOWING_PAISE = 100;

export interface StoreChoice {
  /** The store the Add button uses: one already in the cart if it stocks this medicine, otherwise the nearest. */
  store: StoreOffer;
  /** True when the cart already has other stores and none of them stocks this medicine, so adding it makes another order. */
  separateOrder: boolean;
  /** A farther store with a lower price, offered as a choice and never picked on its own. */
  cheaper: StoreOffer | null;
}

export function chooseStore(m: Medicine, cart: CartItem[]): StoreChoice {
  const stores: StoreOffer[] = m.stores?.length ? m.stores : [{ pharmacyId: m.bestPharmacyId, pharmacyName: m.bestPharmacyName, pricePaise: m.minPricePaise, mrpPaise: m.mrpPaise, distanceM: null }];
  const inCart = new Set(cart.map((c) => c.pharmacyId));
  const sameStore = stores.find((s) => inCart.has(s.pharmacyId));   // stores are nearest first
  const store = sameStore ?? stores[0];
  const cheaper = stores.filter((s) => s.pharmacyId !== store.pharmacyId && s.pricePaise <= store.pricePaise - WORTH_SHOWING_PAISE).sort((a, b) => a.pricePaise - b.pricePaise)[0] ?? null;
  return { store, separateOrder: inCart.size > 0 && !sameStore, cheaper };
}
