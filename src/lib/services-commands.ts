import type { Handler } from '@/lib/services-base';
import { budget, complaints, government, importOld, notes, performance } from '@/lib/services-desk';
import { guides, inspections, operators } from '@/lib/services-holders';
import { fees, permits } from '@/lib/services-permits';

/** Every area of `POST /api/services/<area>`. */
export const SERVICES_HANDLERS: Record<string, Handler> = { permits, inspections, operators, guides, fees, government, complaints, performance, budget, notes, import: importOld };
