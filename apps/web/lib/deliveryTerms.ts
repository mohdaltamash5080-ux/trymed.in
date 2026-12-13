'use client';
import { useEffect, useState } from 'react';
import { api } from './api';

export interface DeliveryTerms { deliveryFeePaise: number; freeDeliveryAbovePaise: number; platformFeePaise: number }
let cached: DeliveryTerms | null = null;

/** The fee rules orders are priced with (free-delivery threshold and fees), read once per visit. */
export function useDeliveryTerms() {
  const [t, setT] = useState<DeliveryTerms | null>(cached);
  useEffect(() => { if (!cached) api<DeliveryTerms>('/settings/delivery').then((v) => { cached = v; setT(v); }).catch(() => {}); }, []);
  return t;
}

/** Progress towards free delivery for one pharmacy's ready (non-prescription) items. Null when there is nothing to measure. */
export function freeDeliveryProgress(terms: DeliveryTerms | null, readyTotalPaise: number) {
  if (!terms || terms.freeDeliveryAbovePaise <= 0 || readyTotalPaise <= 0) return null;
  const left = Math.max(0, terms.freeDeliveryAbovePaise - readyTotalPaise);
  return { left, unlocked: left === 0, pct: Math.min(100, Math.round((readyTotalPaise / terms.freeDeliveryAbovePaise) * 100)) };
}
