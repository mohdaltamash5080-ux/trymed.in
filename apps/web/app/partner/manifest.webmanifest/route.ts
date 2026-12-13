import { headers } from 'next/headers';
import { manifestResponse } from '@/lib/appManifest';

export const dynamic = 'force-dynamic';
export async function GET() { return manifestResponse('partner', (await headers()).get('host')); }
