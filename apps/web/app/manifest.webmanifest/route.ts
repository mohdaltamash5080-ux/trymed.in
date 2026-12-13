import { headers } from 'next/headers';
import { kindForHost, manifestResponse } from '@/lib/appManifest';

export const dynamic = 'force-dynamic';
/** The main address serves the customer app; partner.… and delivery.… addresses serve their own app. */
export async function GET() { const host = (await headers()).get('host'); return manifestResponse(kindForHost(host), host); }
