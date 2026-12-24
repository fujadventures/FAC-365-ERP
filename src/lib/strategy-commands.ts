import type { Handler } from '@/lib/strategy-base';
import { scorecard, updates } from '@/lib/strategy-kpi-commands';
import { excellence, importOld, notes, processes, reports, reviews } from '@/lib/strategy-office-commands';
import { goals, initiatives, risks } from '@/lib/strategy-plan-commands';

/** Every change to a Strategy register, by the page it belongs to. */
export const STRATEGY_HANDLERS: Record<string, Handler> = { goals, initiatives, scorecard, updates, risks, excellence, processes, reviews, reports, notes, import: importOld };
