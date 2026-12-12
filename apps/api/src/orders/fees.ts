import type { Settings } from '../settings/settings.service';
/** Fees come from platform settings and are always computed on the server. */
export function computeFees(itemsTotalPaise: number, s: Pick<Settings, 'deliveryFeePaise' | 'freeDeliveryAbovePaise' | 'platformFeePaise'>) {
  const delivery = itemsTotalPaise >= s.freeDeliveryAbovePaise ? 0 : s.deliveryFeePaise;
  return { deliveryFeePaise: delivery, platformFeePaise: s.platformFeePaise, totalPaise: itemsTotalPaise + delivery + s.platformFeePaise, freeDeliveryAbovePaise: s.freeDeliveryAbovePaise };
}
