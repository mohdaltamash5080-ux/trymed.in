export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function api<T = any>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    credentials: 'include',
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = Array.isArray(body.message) ? body.message.join('. ') : body.message || 'Something went wrong';
    throw new ApiError(res.status, msg);
  }
  return body as T;
}

export interface Medicine {
  id: string; name: string; brand?: string; genericName?: string; manufacturer?: string; composition?: string;
  strength?: string; packSize?: string; requiresPrescription: boolean; categorySlug?: string; categoryName?: string;
  minPricePaise: number; mrpPaise: number; pharmacyCount: number; isDemo: boolean;
  bestPharmacyId: string; bestPharmacyName: string;
}
export interface Pharmacy {
  id: string; name: string; locality: string; pincode: string; distanceMeters: number; opensAt: string; closesAt: string;
  openNow: boolean; pharmacistAvailable: boolean; estimatedDeliveryMinutes: number; isDemo: boolean; rating: number | null;
}
export interface NearbyResult { serviceable: boolean; message?: string; pharmacies: Pharmacy[] }
export interface Category { id: number; slug: string; name: string }
