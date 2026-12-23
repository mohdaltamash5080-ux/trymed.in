import { Store } from 'lucide-react';

/** Shown wherever a customer sees a pharmacy whose own staff deliver. TRYMED-managed delivery is the default and shows no badge. */
export function DeliveryBadge({ mode, className = '' }: { mode?: string | null; className?: string }) {
  if (mode !== 'store') return null;
  return (
    <span className={`inline-flex items-center gap-1 rounded bg-brand-mint px-1.5 py-0.5 text-[11px] font-semibold text-brand-dark ${className}`} data-testid="delivery-by-store">
      <Store size={12} aria-hidden /> Delivery managed by store
    </span>
  );
}
