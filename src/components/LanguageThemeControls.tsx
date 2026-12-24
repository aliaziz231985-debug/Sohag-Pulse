import { Globe, Moon, Sun } from 'lucide-react';
import type { Language, Theme } from '../types';
import { getTranslations } from '../localization';
import { cn } from '../utilities/cn';

interface LanguageThemeControlsProps {
  language: Language;
  theme: Theme;
  onToggleLanguage: () => void;
  onToggleTheme: () => void;
  className?: string;
}

export function LanguageThemeControls({
  language,
  theme,
  onToggleLanguage,
  onToggleTheme,
  className,
}: LanguageThemeControlsProps) {
  const t = getTranslations(language);

  return (
    <div className={cn('inline-flex items-center gap-1 shrink-0', className)}>
      <button
        type="button"
        onClick={onToggleLanguage}
        aria-label={t.nav.switchLangAria}
        className="inline-flex h-10 sm:h-9 items-center gap-1 sm:gap-1.5 rounded-md px-2 sm:px-2.5 text-xs font-semibold text-[#FFFFFF] hover:bg-white/15 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D6C5AA]"
      >
        <Globe className="h-3.5 w-3.5 text-[#D6C5AA]" aria-hidden="true" />
        <span>{t.nav.switchLangLabel}</span>
      </button>

      <button
        type="button"
        onClick={onToggleTheme}
        aria-label={theme === 'dark' ? t.nav.lightMode : t.nav.darkMode}
        title={theme === 'dark' ? t.nav.lightMode : t.nav.darkMode}
        className="inline-flex h-10 w-10 sm:h-9 sm:w-9 items-center justify-center rounded-md text-[#FFFFFF] hover:bg-white/15 transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D6C5AA]"
      >
        {theme === 'dark' ? (
          <Sun className="h-4 w-4 text-[#D6C5AA]" aria-hidden="true" />
        ) : (
          <Moon className="h-4 w-4 text-[#FFFFFF]" aria-hidden="true" />
        )}
      </button>
    </div>
  );
}
