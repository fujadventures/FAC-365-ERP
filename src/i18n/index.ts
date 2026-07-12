import en from './en';
import ar from './ar';

const dicts: Record<string, Record<string, string>> = { en, ar };

export function t(lang: string, key: string, fallback?: string): string {
  const val = dicts[lang]?.[key];
  if (val !== undefined) return val;
  const enVal = dicts.en?.[key];
  if (enVal !== undefined) return enVal;
  return fallback ?? key;
}

export { en, ar };
