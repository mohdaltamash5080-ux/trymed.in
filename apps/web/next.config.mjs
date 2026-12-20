import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const API = process.env.API_URL || 'http://localhost:4000';

/** @type {import('next').NextConfig} */
export default {
  reactStrictMode: true,
  poweredByHeader: false,
  webpack(config) {
    config.resolve.alias['@'] = root;
    return config;
  },
  // Browser protections for every page. The content policy limits only what cannot break the app: embedding the site in
  // another site, plugins, a changed <base>, and where forms may post. Scripts and images stay open for Google Maps and Next.js.
  async headers() {
    return [{ source: '/:path*', headers: [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'Permissions-Policy', value: 'geolocation=(self), camera=(self), microphone=(self), payment=(self)' },
      { key: 'Content-Security-Policy', value: "frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self'" },
    ] }];
  },
  // Same-origin proxy so httpOnly auth cookies work without CORS configuration.
  async rewrites() { return [{ source: '/api/:path*', destination: `${API}/:path*` }]; },
};
