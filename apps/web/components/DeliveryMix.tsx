import { DeliveryBadge } from './DeliveryBadge';

/** Settlement view: who delivered the orders being settled, so the person handling the money knows who holds the delivery fee and any cash. */
export function DeliveryMix({ total, store }: { total: number; store: number }) {
  if (store <= 0) return <span className="inline-flex items-center gap-1 rounded bg-line/60 px-1.5 py-0.5 text-[11px] font-semibold text-charcoal" data-testid="delivery-by-trymed">Delivery managed by TRYMED</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <DeliveryBadge mode="store" />
      {store < total && <span className="text-[11px] text-muted">{store} of {total} orders by the store, {total - store} by TRYMED</span>}
    </span>);
}
