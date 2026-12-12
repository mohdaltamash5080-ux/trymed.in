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
  // Same-origin proxy so httpOnly auth cookies work without CORS configuration.
  async rewrites() { return [{ source: '/api/:path*', destination: `${API}/:path*` }]; },
};
