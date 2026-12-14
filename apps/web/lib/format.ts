export const rupees = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
export const distance = (m: number) => (m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1)} km`);
export const discountPct = (mrp: number, price: number) => (mrp > price ? Math.round(((mrp - price) / mrp) * 100) : 0);

export const ORDER_STATUS: Record<string, string> = {
  awaiting_payment: 'Waiting for payment', placed: 'Order placed', prescription_review: 'Prescription under review', pharmacy_confirmed: 'Pharmacy confirmed', packing: 'Medicines being packed',
  ready_for_pickup: 'Ready for pickup', delivery_assigned: 'Delivery partner assigned', picked_up: 'Order picked up', out_for_delivery: 'Out for delivery',
  delivered: 'Delivered', cancelled: 'Order cancelled', delivery_failed: 'Delivery failed', refund_initiated: 'Refund initiated', refunded: 'Refunded',
};
export const RX_STATUS: Record<string, string> = {
  uploaded: 'Uploaded', awaiting_review: 'Awaiting review', under_review: 'Under pharmacist review', clarification_required: 'Clarification required',
  approved: 'Approved', rejected: 'Rejected', expired: 'Expired',
};
export const dateTime = (v: string) => new Date(v).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
export const TICKET_STATUS: Record<string, string> = { open: 'Open', in_progress: 'In progress', resolved: 'Resolved', closed: 'Closed' };
const IST = { timeZone: 'Asia/Kolkata' } as const;
const hourLabel = (v: string) => new Date(v).toLocaleTimeString('en-IN', { ...IST, hour: 'numeric', minute: '2-digit', hour12: true }).replace(':00', '').toUpperCase();
/** "6 – 7 PM" for a one-hour delivery window. */
export const slotLabel = (startsAt: string, endsAt: string) => { const a = hourLabel(startsAt), b = hourLabel(endsAt); const ap = (t: string) => t.slice(-2); return ap(a) === ap(b) ? `${a.slice(0, -3)} – ${b}` : `${a} – ${b}`; };
/** "Mon 14 Dec, 6 – 7 PM" for a scheduled order. */
export const whenLabel = (startsAt: string) => `${new Date(startsAt).toLocaleDateString('en-IN', { ...IST, weekday: 'short', day: 'numeric', month: 'short' })}, ${slotLabel(startsAt, new Date(new Date(startsAt).getTime() + 3600000).toISOString())}`;

/** "today at 9:00 am", "tomorrow at 9:00 am" or "Wed, 16 Dec at 9:00 am" for an opening time (India time). */
export const opensLabel = (iso: string, now: Date = new Date()) => {
  const t = new Date(iso); const day = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const time = t.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true }).replace(/\s?(am|pm)/i, (m) => ` ${m.trim().toLowerCase()}`);
  const diff = Math.round((new Date(day(t)).getTime() - new Date(day(now)).getTime()) / 86400000);
  return `${diff <= 0 ? 'today' : diff === 1 ? 'tomorrow' : t.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short' })} at ${time}`;
};
