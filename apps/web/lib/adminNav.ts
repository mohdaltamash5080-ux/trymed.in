export type AdminRole = 'super_admin' | 'verifier' | 'finance' | 'support';
/** Which admin roles see which area. Mirrors the API's enforcement; the API remains the authority. */
export const ADMIN_NAV: { href: string; label: string; roles: AdminRole[] }[] = [
  { href: '/admin', label: 'Dashboard', roles: ['super_admin', 'verifier', 'finance', 'support'] },
  { href: '/admin/pharmacies', label: 'Pharmacies', roles: ['super_admin', 'verifier'] },
  { href: '/admin/delivery', label: 'Delivery', roles: ['super_admin', 'verifier'] },
  { href: '/admin/catalogue', label: 'Catalogue', roles: ['super_admin', 'verifier'] },
  { href: '/admin/photos', label: 'Photos', roles: ['super_admin', 'verifier'] },
  { href: '/admin/orders', label: 'Orders', roles: ['super_admin', 'finance', 'support'] },
  { href: '/admin/refunds', label: 'Refunds', roles: ['super_admin', 'finance'] },
  { href: '/admin/settlements', label: 'Settlements', roles: ['super_admin', 'finance'] },
  { href: '/admin/cod', label: 'COD cash', roles: ['super_admin', 'finance'] },
  { href: '/admin/support', label: 'Support', roles: ['super_admin', 'support'] },
  { href: '/admin/settings', label: 'Settings', roles: ['super_admin', 'finance'] },
  { href: '/admin/staff', label: 'Staff', roles: ['super_admin'] },
];
export const ROLE_LABEL: Record<AdminRole, string> = { super_admin: 'Super admin', verifier: 'Verifier', finance: 'Finance', support: 'Support' };
