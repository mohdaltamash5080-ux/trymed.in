export const PHARMACY_ROLES = ['pharmacy_owner', 'pharmacist', 'pharmacy_staff'];
export type Area = 'admin' | 'partner' | 'delivery';

/** Where each kind of account starts after signing in. */
export const roleHome = (role?: string) => (role === 'admin' ? '/admin' : role === 'delivery_partner' ? '/delivery' : role && PHARMACY_ROLES.includes(role) ? '/partner/dashboard' : '/');

/** A same-site path to return to after sign-in, or null. Anything that could leave the site is refused. */
export const safeNext = (v: string | null) => (v && /^\/(?!\/)[^\\]*$/.test(v) && !/^\/(partner\/|delivery\/)?login/.test(v) ? v : null);

/** Which accounts clearly belong to another area. A customer is allowed everywhere because customers apply to become partners. */
export const wrongAreaFor = (role: string, area: Area) =>
  area === 'admin' ? role !== 'admin' : area === 'partner' ? role === 'admin' || role === 'delivery_partner' : role === 'admin' || PHARMACY_ROLES.includes(role);

/** Where to send someone who is not signed in. The pharmacy and delivery apps have their own sign-in address so the installed app never leaves its own scope. */
export const loginPathFor = (path: string) => `${path.startsWith('/partner') ? '/partner/login' : path.startsWith('/delivery') ? '/delivery/login' : '/login'}?next=${encodeURIComponent(path)}`;
