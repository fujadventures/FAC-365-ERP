import type { Tone } from '@/components/proto-v2/types';

/** The colour of every asset status, on the register and on the scanned card. */
export const STAGE_TONE: Record<string, Tone> = { 'In service': 'ok', Issued: 'in', 'Under repair': 'at', Quarantined: 'cr', 'In storage': 'nu', Lost: 'cr', Disposed: 'nu', Draft: 'nu' };
