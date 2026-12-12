import type { Settings } from '../settings/settings.service';

export type DemandLevel = 'normal' | 'busy' | 'very_busy';
export interface Demand { level: DemandLevel; deliveryFeePaise: number; extraMinutes: number }

/**
 * Busy-time level from the number of orders waiting for delivery and the number of riders online.
 * It never raises anything when the feature is off, when no rider is online (the ratio would mean nothing),
 * or when only a few orders are waiting. Medicine prices are never affected: only the delivery fee and time estimate.
 */
export function demandFor(s: Pick<Settings, 'surgeEnabled' | 'busyAtRatio10' | 'veryBusyAtRatio10' | 'busyMinWaiting' | 'busyFeePaise' | 'veryBusyFeePaise' | 'busyExtraMinutes' | 'veryBusyExtraMinutes' | 'deliveryFeePaise'>, waiting: number, online: number): Demand {
  const normal: Demand = { level: 'normal', deliveryFeePaise: s.deliveryFeePaise, extraMinutes: 0 };
  if (!s.surgeEnabled || online < 1 || waiting < s.busyMinWaiting) return normal;
  const ratio10 = (waiting * 10) / online;
  if (ratio10 >= s.veryBusyAtRatio10) return { level: 'very_busy', deliveryFeePaise: s.veryBusyFeePaise, extraMinutes: s.veryBusyExtraMinutes };
  if (ratio10 >= s.busyAtRatio10) return { level: 'busy', deliveryFeePaise: s.busyFeePaise, extraMinutes: s.busyExtraMinutes };
  return normal;
}
