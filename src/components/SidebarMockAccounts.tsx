import { useState } from 'react';
import {
  ArrowUpRight,
  ChevronDown,
  FlaskConical,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import {
  MOCK_OFFICIAL_CATEGORY_ACCOUNTS,
  MOCK_TEST_ACCOUNTS,
  useAuth,
} from '../hooks/useAuth';
import { isSuperAdminEmail } from '../services/authService';
import { OFFICIAL_DEPARTMENT_CATEGORIES } from '../services/previewData';
import type { AppShellRoute, IssueCategoryId, Language } from '../types';
import { cn } from '../utilities/cn';

interface SidebarMockAccountsProps {
  language: Language;
  onNavigate: (route: AppShellRoute) => void;
  onOpenDeptConsole?: (categoryId: IssueCategoryId) => void;
  onItemSelect?: () => void;
  showAdminReturn?: boolean;
}

export function SidebarMockAccounts({
  language,
  onNavigate,
  onOpenDeptConsole,
  onItemSelect,
  showAdminReturn = false,
}: SidebarMockAccountsProps) {
  const isAr = language === 'ar';
  const {
    firebaseUser,
    isAdminRecord,
    testAccountMode,
    activeMockOfficialCategory,
    enterTestAccount,
    enterMockCategoryOfficial,
  } = useAuth();
  const [expanded, setExpanded] = useState(true);

  const canAccessMocks =
    isAdminRecord ||
    Boolean(firebaseUser?.emailVerified && isSuperAdminEmail(firebaseUser?.email));

  if (!canAccessMocks) return null;

  const isCitizenActive = testAccountMode === 'citizen';
  const isApplicantActive =
    testAccountMode === 'official_applicant' && !activeMockOfficialCategory;

  const openApplicantStep = (target: 'onboarding' | 'official-request' | 'pending-approval') => {
    enterTestAccount('official_applicant');
    onItemSelect?.();
    onNavigate(target);
  };

  return (
    <div className="space-y-2 pt-3 border-t border-white/15">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#D6C5AA]/90 hover:text-[#FFFFFF] hover:bg-white/10 transition-colors cursor-pointer"
      >
        <span className="inline-flex items-center gap-1.5 min-w-0">
          <FlaskConical className="h-3.5 w-3.5 shrink-0 text-[#E8C77B]" aria-hidden="true" />
          <span className="truncate">
            {isAr ? 'الحسابات التجريبية (9)' : 'Mock accounts (9)'}
          </span>
        </span>
        <ChevronDown
          className={cn(
            'h-3.5 w-3.5 shrink-0 transition-transform duration-200',
            expanded ? 'rotate-180' : ''
          )}
          aria-hidden="true"
        />
      </button>

      {expanded && (
        <div className="space-y-2.5">
          {/* Core Sandbox Accounts (2) */}
          <div className="space-y-1">
            <p className="px-2.5 text-[11px] font-medium text-[#D6C5AA]/70">
              {isAr ? 'بوابات التجربة' : 'Sandbox flows'}
            </p>

            {/* 1. Test Citizen */}
            <button
              type="button"
              onClick={() => {
                enterTestAccount('citizen');
                onItemSelect?.();
                onNavigate('citizen');
              }}
              title={MOCK_TEST_ACCOUNTS.citizen.email}
              className={cn(
                'flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-xs transition-colors cursor-pointer',
                isCitizenActive
                  ? 'bg-[#D6C5AA] text-[#23150E] font-semibold'
                  : 'text-[#F5F0E6] hover:bg-white/10 hover:text-white font-medium'
              )}
            >
              <UserCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="truncate">
                  {isAr ? 'مواطن تجريبي' : MOCK_TEST_ACCOUNTS.citizen.displayName}
                </p>
                <p
                  className={cn(
                    'truncate text-[10px]',
                    isCitizenActive ? 'text-[#2B1910]/75' : 'text-[#D6C5AA]/75'
                  )}
                >
                  {isAr ? 'تقديم ومتابعة البلاغات' : 'Citizen portal & reports'}
                </p>
              </div>
              <ArrowUpRight className="h-3 w-3 shrink-0 opacity-70" aria-hidden="true" />
            </button>

            {/* 2. Official Applicant + Quick Flow Jumps */}
            <div
              className={cn(
                'rounded-md border transition-colors',
                isApplicantActive
                  ? 'border-[#E8C77B]/60 bg-white/12'
                  : 'border-white/10 bg-white/4'
              )}
            >
              <button
                type="button"
                onClick={() => openApplicantStep('official-request')}
                title={MOCK_TEST_ACCOUNTS.officialApplicant.email}
                className={cn(
                  'flex w-full items-center gap-2 rounded-t-lg px-2.5 py-1.5 text-start text-xs transition-colors cursor-pointer',
                  isApplicantActive
                    ? 'bg-[#D6C5AA] text-[#23150E] font-semibold'
                    : 'text-[#F5F0E6] hover:bg-white/10 hover:text-white font-medium'
                )}
              >
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="truncate">
                    {isAr ? 'متقدم رسمي (تجريبي)' : MOCK_TEST_ACCOUNTS.officialApplicant.displayName}
                  </p>
                  <p
                    className={cn(
                      'truncate text-[10px]',
                      isApplicantActive ? 'text-[#2B1910]/75' : 'text-[#D6C5AA]/75'
                    )}
                  >
                    {isAr ? 'طلب واعتماد الجهات' : 'Verification & pending flow'}
                  </p>
                </div>
                <ArrowUpRight className="h-3 w-3 shrink-0 opacity-70" aria-hidden="true" />
              </button>

              <div className="grid grid-cols-3 gap-1 px-1.5 py-1.5 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => openApplicantStep('onboarding')}
                  className="rounded px-1.5 py-1 text-[10px] font-medium text-[#F5F0E6]/90 hover:bg-white/14 hover:text-white transition-colors truncate cursor-pointer"
                >
                  {isAr ? 'الاختيار' : 'Onboard'}
                </button>
                <button
                  type="button"
                  onClick={() => openApplicantStep('official-request')}
                  className="rounded px-1.5 py-1 text-[10px] font-medium text-[#F5F0E6]/90 hover:bg-white/14 hover:text-white transition-colors truncate cursor-pointer"
                >
                  {isAr ? 'النموذج' : 'Form'}
                </button>
                <button
                  type="button"
                  onClick={() => openApplicantStep('pending-approval')}
                  className="rounded px-1.5 py-1 text-[10px] font-medium text-[#F5F0E6]/90 hover:bg-white/14 hover:text-white transition-colors truncate cursor-pointer"
                >
                  {isAr ? 'الانتظار' : 'Pending'}
                </button>
              </div>
            </div>
          </div>

          {/* 7 Category Official Accounts */}
          <div className="space-y-1">
            <p className="px-2.5 text-[11px] font-medium text-[#D6C5AA]/70">
              {isAr ? 'مسؤولو القطاعات (7)' : 'Sector officials (7)'}
            </p>
            <div className="space-y-0.5">
              {MOCK_OFFICIAL_CATEGORY_ACCOUNTS.map((acct) => {
                const catMeta = OFFICIAL_DEPARTMENT_CATEGORIES.find(
                  (c) => c.id === acct.categoryId
                );
                const isActive =
                  testAccountMode === 'official_applicant' &&
                  activeMockOfficialCategory === acct.categoryId;

                return (
                  <button
                    key={acct.uid}
                    type="button"
                    onClick={() => {
                      enterMockCategoryOfficial(acct.categoryId, 'approved');
                      onItemSelect?.();
                      if (onOpenDeptConsole) {
                        onOpenDeptConsole(acct.categoryId);
                      } else {
                        onNavigate('department');
                      }
                    }}
                    title={`${acct.displayName} · ${acct.email}`}
                    className={cn(
                      'flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-xs transition-colors cursor-pointer',
                      isActive
                        ? 'bg-[#D6C5AA] text-[#23150E] font-semibold'
                        : 'text-[#F5F0E6]/92 hover:bg-white/10 hover:text-white'
                    )}
                  >
                    <span
                      className={cn(
                        'inline-flex h-5 w-5 items-center justify-center rounded text-[10px] font-mono font-bold shrink-0',
                        isActive
                          ? 'bg-[#2B1910]/15 text-[#2B1910]'
                          : 'bg-white/12 text-[#E8C77B]'
                      )}
                    >
                      {acct.categoryId.slice(0, 1).toUpperCase()}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">
                        {catMeta ? catMeta.name[language] : acct.categoryId}
                      </p>
                      <p
                        className={cn(
                          'truncate text-[10px]',
                          isActive ? 'text-[#2B1910]/80' : 'text-[#D6C5AA]/75'
                        )}
                      >
                        {acct.displayName.replace(' (Test)', '')}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {showAdminReturn && testAccountMode !== 'none' && (
            <button
              type="button"
              onClick={() => {
                enterTestAccount('none');
                onItemSelect?.();
                onNavigate('admin');
              }}
              className="mt-1 flex w-full items-center justify-center gap-1.5 rounded-md border border-[#E8C77B]/45 bg-[#2B1910]/35 px-2.5 py-1.5 text-[11px] font-semibold text-[#F5F0E6] hover:bg-white/15 transition-colors cursor-pointer"
            >
              <span>{isAr ? 'العودة للإدارة العليا' : 'Back to Super Admin'}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
