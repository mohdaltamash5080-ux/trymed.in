export class ApiError extends Error {
  /** Messages per form field (from the API's validation), e.g. { bankIfsc: ['IFSC must be …'] }. */
  constructor(public status: number, message: string, public fields: Record<string, string[]> = {}) { super(message); }
}

// The access token lasts 15 minutes. When it has expired, renew it once (shared by concurrent calls) and retry,
// instead of showing "Unauthorized" in the middle of filling a long form.
let renewing: Promise<boolean> | null = null;
function renewSession(): Promise<boolean> {
  if (!renewing) {
    renewing = fetch('/api/auth/refresh', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' } })
      .then((r) => r.ok).catch(() => false)
      .finally(() => { setTimeout(() => { renewing = null; }, 0); });
  }
  return renewing;
}

export async function api<T = any>(path: string, init?: RequestInit, retried = false): Promise<T> {
  const res = await fetch(`/api${path}`, {
    credentials: 'include',
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  const body = await res.json().catch(() => ({}));
  if (res.status === 401 && !retried && !path.startsWith('/auth/')) {
    if (await renewSession()) return api<T>(path, init, true);
    throw new ApiError(401, 'Your session has expired. Please log in again.');
  }
  if (!res.ok) {
    const msg = Array.isArray(body.message) ? body.message.join('. ') : body.message || 'Something went wrong';
    throw new ApiError(res.status, msg, body.errors && typeof body.errors === 'object' ? body.errors : {});
  }
  return body as T;
}

export interface Medicine {
  id: string; name: string; brand?: string; genericName?: string; manufacturer?: string; composition?: string;
  strength?: string; packSize?: string; requiresPrescription: boolean; categorySlug?: string; categoryName?: string;
  minPricePaise: number; mrpPaise: number; pharmacyCount: number; isDemo: boolean;
  bestPharmacyId: string; bestPharmacyName: string; imageUrl?: string | null;
  /** Stores that stock it, nearest first (up to 5). Missing on older saved "recently viewed" entries. */
  stores?: StoreOffer[];
}
export interface StoreOffer { pharmacyId: string; pharmacyName: string; pricePaise: number; mrpPaise: number; distanceM: number | null; deliveryMode?: 'trymed' | 'store' }
export interface Pharmacy {
  id: string; name: string; locality: string; pincode: string; distanceMeters: number; opensAt: string; closesAt: string;
  openNow: boolean; closedToday?: boolean; pharmacistAvailable: boolean; estimatedDeliveryMinutes: number; etaSource?: 'road' | 'estimate'; isDemo: boolean; deliveryMode?: 'trymed' | 'store'; rating: number | null; ratingCount?: number;
}
export interface NearbyResult { serviceable: boolean; message?: string; pharmacies: Pharmacy[] }
export interface Category { id: number; slug: string; name: string }
