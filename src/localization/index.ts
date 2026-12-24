import { ar } from './ar';
import { en } from './en';
import type { Language } from '../types';

export const translations = {
  en,
  ar,
} as const;

export type TranslationDict = typeof en;

export function getTranslations(language: Language): TranslationDict {
  return translations[language] as unknown as TranslationDict;
}
