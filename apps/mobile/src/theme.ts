export const c = { green: '#146C43', dark: '#0D4F32', mint: '#EAF5EE', cream: '#FAFAF7', charcoal: '#202420', muted: '#6B7280', orange: '#E88B32', red: '#DC2626', line: '#E5E7EB', white: '#FFFFFF' };
export const radius = 6;
export const rupees = (paise: number) => '₹' + (paise / 100).toLocaleString('en-IN', { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 });
export const km = (m: number) => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`);
export const ORDER_STATUS: Record<string, string> = {
  awaiting_payment: 'Waiting for payment', placed: 'Order placed', prescription_review: 'Prescription under review', pharmacy_confirmed: 'Pharmacy confirmed', packing: 'Being packed',
  ready_for_pickup: 'Ready, finding a delivery partner', delivery_assigned: 'Delivery partner assigned', picked_up: 'Picked up', out_for_delivery: 'Out for delivery', delivered: 'Delivered',
  cancelled: 'Cancelled', delivery_failed: 'Delivery failed', refund_initiated: 'Refund initiated', refunded: 'Refunded',
};
export const when = (v: string) => new Date(v).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export const RX_STATUS: Record<string, string> = { uploaded: 'Uploaded', awaiting_review: 'Awaiting review', under_review: 'Under pharmacist review', clarification_required: 'Clarification required', approved: 'Approved', rejected: 'Not accepted', expired: 'Expired' };
