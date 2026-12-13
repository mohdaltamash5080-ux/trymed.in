import { headers } from 'next/headers';
import { manifestResponse } from '@/lib/appManifest';

export const dynamic = 'force-dynamic';
export async function GET() { return manifestResponse('delivery', (await headers()).get('host')); }
