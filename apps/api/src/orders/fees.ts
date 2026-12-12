import type { Settings } from '../settings/settings.service';
import type { Demand } from '../common/demand';
/** Fees come from platform settings and are always computed on the server. Busy-time raises only the delivery fee. */
export function computeFees(itemsTotalPaise: number, s: Pick<Settings, 'deliveryFeePaise' | 'freeDeliveryAbovePaise' | 'platformFeePaise'>, demand?: Demand) {
  const fee = demand ? demand.deliveryFeePaise : s.deliveryFeePaise;
  const delivery = itemsTotalPaise >= s.freeDeliveryAbovePaise ? 0 : fee;
  return {
    deliveryFeePaise: delivery, platformFeePaise: s.platformFeePaise, totalPaise: itemsTotalPaise + delivery + s.platformFeePaise, freeDeliveryAbovePaise: s.freeDeliveryAbovePaise,
    demandLevel: demand?.level ?? 'normal', etaExtraMinutes: demand?.extraMinutes ?? 0, baseDeliveryFeePaise: s.deliveryFeePaise,
  };
}
