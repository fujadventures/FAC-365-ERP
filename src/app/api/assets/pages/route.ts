import type { NextRequest } from 'next/server';
import { assetRead } from '@/lib/asset-server';

/** Everything the Assets pages show; `?file=` one stored file, `?asset=` the card behind a scanned code. */
export const dynamic = 'force-dynamic';
export const GET = (req: NextRequest) => assetRead(req);
