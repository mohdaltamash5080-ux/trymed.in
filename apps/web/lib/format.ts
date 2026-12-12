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
