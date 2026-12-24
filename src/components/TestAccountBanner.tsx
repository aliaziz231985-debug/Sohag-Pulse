import { ArrowLeft, ArrowRight, FlaskConical, ShieldCheck, UserCheck } from 'lucide-react';
import {
  MOCK_OFFICIAL_CATEGORY_ACCOUNTS,
  MOCK_TEST_ACCOUNTS,
  type TestAccountMode,
} from '../hooks/useAuth';
import { OFFICIAL_DEPARTMENT_CATEGORIES } from '../services/previewData';
import type { AppShellRoute, IssueCategoryId, Language } from '../types';
import { cn } from '../utilities/cn';

interface TestAccountBannerProps {
  language: Language;
  mode: TestAccountMode;
  activeCategory?: Exclude<IssueCategoryId, 'other'> | null;
  activeRoute: AppShellRoute;
  onSwitchMode: (mode: TestAccountMode, targetRoute: AppShellRoute) => void;
  onNavigate: (route: AppShellRoute) => void;
  onExit: () => void;
}

export function TestAccountBanner({
  language,
  mode,
  activeCategory,
  activeRoute,
  onSwitchMode,
  onNavigate,
  onExit,
}: TestAccountBannerProps) {
  if (mode === 'none') return null;
  const isAr = language === 'ar';
  const BackIcon = isAr ? ArrowRight : ArrowLeft;
  const categoryOfficial =
    mode === 'official_applicant' && activeCategory
      ? MOCK_OFFICIAL_CATEGORY_ACCOUNTS.find((a) => a.categoryId === activeCategory)
      : undefined;
  const categoryMeta = categoryOfficial
    ? OFFICIAL_DEPARTMENT_CATEGORIES.find((c) => c.id === categoryOfficial.categoryId)
    : undefined;
  const account =
    mode === 'citizen'
      ? MOCK_TEST_ACCOUNTS.citizen
      : categoryOfficial
        ? {
            uid: categoryOfficial.uid,
            email: categoryOfficial.email,
            displayName: categoryOfficial.displayName,
          }
        : MOCK_TEST_ACCOUNTS.officialApplicant;

  return (
    <div
      role="region"
      aria-label="Test Account Sandbox"
      className="sticky top-0 z-50 border-b border-[#D6C5AA]/45 bg-[#2B1910] text-[#FFFFFF] px-3 sm:px-5 py-2"
    >
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1 rounded bg-[#D6C5AA] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-[#2B1910]">
            <FlaskConical className="h-3 w-3" aria-hidden="true" />
            <span>{isAr ? 'حساب تجريبي' : 'TEST ACCOUNT'}</span>
          </span>
          <span className="font-semibold truncate">{account.displayName}</span>
          {categoryMeta && (
            <span className="rounded bg-[#4A2C1D] px-1.5 py-0.5 text-[10px] font-semibold text-[#D6C5AA]">
              {categoryMeta.name[language]}
            </span>
          )}
          <span dir="ltr" className="hidden sm:inline font-mono text-[11px] text-[#F5F0E6]">
            {account.email} · {account.uid}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {mode === 'official_applicant' ? (
            <>
              {(
                [
                  { route: 'onboarding' as const, label: isAr ? 'اختيار النوع' : 'Onboarding' },
                  { route: 'official-request' as const, label: isAr ? 'نموذج الطلب' : 'Request Form' },
                  { route: 'pending-approval' as const, label: isAr ? 'قيد الانتظار' : 'Pending' },
                  { route: 'department' as const, label: isAr ? 'لوحة المسؤول' : 'Official Dept' },
                ]
              ).map((item) => (
                <button
                  key={item.route}
                  type="button"
                  onClick={() => onNavigate(item.route)}
                  className={cn(
                    'rounded px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer',
                    activeRoute === item.route
                      ? 'bg-[#FFFFFF] text-[#2B1910]'
                      : 'bg-white/10 text-[#F5F0E6] hover:bg-white/20'
                  )}
                >
                  {item.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => onSwitchMode('citizen', 'citizen')}
                className="inline-flex items-center gap-1 rounded bg-white/10 px-2 py-1 text-[11px] font-medium text-[#F5F0E6] hover:bg-white/20 cursor-pointer"
              >
                <UserCheck className="h-3 w-3" aria-hidden="true" />
                <span>{isAr ? 'تبديل لمواطن' : 'Switch to Citizen'}</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => onSwitchMode('official_applicant', 'official-request')}
              className="inline-flex items-center gap-1 rounded bg-white/10 px-2 py-1 text-[11px] font-medium text-[#F5F0E6] hover:bg-white/20 cursor-pointer"
            >
              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
              <span>{isAr ? 'تبديل لمتقدم رسمي' : 'Switch to Official Applicant'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-1 rounded bg-[#D6C5AA] px-2.5 py-1 text-[11px] font-bold text-[#2B1910] hover:bg-[#E4D7C3] cursor-pointer"
          >
            <BackIcon className="h-3 w-3" aria-hidden="true" />
            <span>{isAr ? 'العودة للإدارة العليا' : 'Back to Super Admin'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
