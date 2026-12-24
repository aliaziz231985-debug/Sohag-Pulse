import { useState } from 'react';
import { Building2, Check, LogOut, UserCheck } from 'lucide-react';
import { Button, Card, ScrollReveal, Select } from '../components/ui';
import { MOCK_TEST_ACCOUNTS, useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/useToast';
import { getTranslations } from '../localization';
import { SOHAG_CENTERS } from '../services/previewData';
import type { AppShellRoute, Language } from '../types';

interface AccountTypePageProps {
  language: Language;
  onNavigate: (route: AppShellRoute) => void;
}

export function AccountTypePage({ language, onNavigate }: AccountTypePageProps) {
  const t = getTranslations(language);
  const {
    firebaseUser,
    testAccountMode,
    enterTestAccount,
    isBusy,
    chooseCitizenAccount,
    logout,
  } = useAuth();
  const { showToast } = useToast();
  const [preferredCenterId, setPreferredCenterId] = useState('');
  const isSandbox = testAccountMode !== 'none';
  const displayedEmail = isSandbox
    ? testAccountMode === 'citizen'
      ? MOCK_TEST_ACCOUNTS.citizen.email
      : MOCK_TEST_ACCOUNTS.officialApplicant.email
    : firebaseUser?.email;

  const handleCitizen = async () => {
    if (isSandbox) {
      enterTestAccount('citizen');
      showToast({
        variant: 'success',
        title: t.auth.citizenActivatedTitle,
        description:
          language === 'ar'
            ? 'معاينة تجريبية فقط — لم يتم تعديل حسابك الحقيقي.'
            : 'Sandbox preview only — your real Super Admin account was not modified.',
      });
      onNavigate('citizen');
      return;
    }
    try {
      const next = await chooseCitizenAccount(
        language,
        preferredCenterId || undefined
      );
      showToast({
        variant: 'success',
        title: t.auth.citizenActivatedTitle,
        description: t.auth.citizenActivatedBody,
      });
      onNavigate(next);
    } catch {
      showToast({
        variant: 'error',
        title: t.auth.signInErrorGeneric,
      });
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 sm:px-6 py-12 sm:py-16 space-y-8">
      <ScrollReveal>
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-semibold text-[#7A4E2D] dark:text-[#D6C5AA]">
              {t.auth.onboarding.kicker}
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold text-[#4A2C1D] dark:text-[#FFFFFF]">
              {t.auth.onboarding.title}
            </h1>
            <p className="text-sm sm:text-base text-[#4F3629] dark:text-[#EDE5D6] leading-relaxed">
              {t.auth.onboarding.subtitle}
            </p>
            {displayedEmail && (
              <p className="text-xs text-[#6E5242] dark:text-[#D9CBB5]">
                {t.auth.onboarding.signedInAs}:{' '}
                <span className="font-semibold text-[#4A2C1D] dark:text-[#FFFFFF]">
                  {displayedEmail}
                </span>
              </p>
            )}
          </div>

          <Button
            variant="ghost"
            size="sm"
            onClick={async () => {
              await logout();
              onNavigate('landing');
            }}
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.auth.signOut}</span>
          </Button>
        </div>
      </ScrollReveal>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
        {/* Option A: Citizen (immediate activation) */}
        <ScrollReveal variant="scale" delayMs={60} className="h-full">
          <Card padding="lg" className="h-full flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-md bg-[#FAF7F2] dark:bg-[#2C1C14] border border-[#D6C5AA]/50 text-[#4A2C1D] dark:text-[#D6C5AA]">
                <UserCheck className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="text-xs font-semibold text-[#7A4E2D] dark:text-[#D6C5AA]">
                {t.auth.onboarding.citizenBadge}
              </span>
            </div>

            <div>
              <h2 className="text-xl font-bold text-[#4A2C1D] dark:text-[#FFFFFF]">
                {t.auth.onboarding.citizenTitle}
              </h2>
              <p className="mt-1.5 text-sm text-[#4F3629] dark:text-[#EDE5D6] leading-relaxed">
                {t.auth.onboarding.citizenDesc}
              </p>
            </div>

            <ul className="space-y-2 text-xs sm:text-sm text-[#2B1910] dark:text-[#EDE5D6]">
              {t.auth.onboarding.citizenBullets.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <Check
                    className="h-4 w-4 text-[#7A4E2D] dark:text-[#D6C5AA] shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>

            <Select
              label={t.auth.onboarding.preferredCenterLabel}
              value={preferredCenterId}
              onChange={(e) => setPreferredCenterId(e.target.value)}
              options={[
                { value: '', label: t.auth.onboarding.preferredCenterNone },
                ...SOHAG_CENTERS.map((c) => ({
                  value: c.id,
                  label: c.name[language],
                })),
              ]}
            />
          </div>

          <Button
            variant="accent"
            size="lg"
            fullWidth
            disabled={isBusy}
            onClick={() => void handleCitizen()}
          >
            {t.auth.onboarding.citizenCta}
          </Button>
          </Card>
        </ScrollReveal>

        {/* Option B: Government Official (verification request only) */}
        <ScrollReveal variant="scale" delayMs={120} className="h-full">
          <Card padding="lg" className="h-full flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-md bg-[#4A2C1D] dark:bg-[#2E1A10] text-[#D6C5AA]">
                <Building2 className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="text-xs font-semibold text-[#4A2C1D] dark:text-[#D6C5AA]">
                {t.auth.onboarding.officialBadge}
              </span>
            </div>

            <div>
              <h2 className="text-xl font-bold text-[#4A2C1D] dark:text-[#FFFFFF]">
                {t.auth.onboarding.officialTitle}
              </h2>
              <p className="mt-1.5 text-sm text-[#4F3629] dark:text-[#EDE5D6] leading-relaxed">
                {t.auth.onboarding.officialDesc}
              </p>
            </div>

            <ul className="space-y-2 text-xs sm:text-sm text-[#2B1910] dark:text-[#EDE5D6]">
              {t.auth.onboarding.officialBullets.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <Check
                    className="h-4 w-4 text-[#4A2C1D] dark:text-[#D6C5AA] shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <Button
            variant="primary"
            size="lg"
            fullWidth
            disabled={isBusy}
            onClick={() => onNavigate('official-request')}
          >
            {t.auth.onboarding.officialCta}
          </Button>
          </Card>
        </ScrollReveal>
      </div>
    </div>
  );
}
