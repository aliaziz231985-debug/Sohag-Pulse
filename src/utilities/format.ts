import type { Language } from '../types';

export function formatNumber(value: number, language: Language): string {
  return new Intl.NumberFormat(language === 'ar' ? 'ar-EG' : 'en-US').format(value);
}

export function formatPercent(value: number, language: Language): string {
  return new Intl.NumberFormat(language === 'ar' ? 'ar-EG' : 'en-US', {
    style: 'percent',
    maximumFractionDigits: 0,
  }).format(value / 100);
}
