import { Clock, LogOut, RefreshCw, ShieldAlert } from 'lucide-react';
import { Button, Card, ScrollReveal, StatusBadge } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/useToast';
import { getTranslations } from '../localization';
import { SAMPLE_CATEGORIES, SOHAG_CENTERS } from '../services/previewData';
import type { AppShellRoute, Language } from '../types';

interface AccountStatusPageProps {
  mode: 'pending' | 'suspended';
  language: Language;
  onNavigate: (route: AppShellRoute) => void;
}

export function AccountStatusPage({ mode, language, onNavigate }: AccountStatusPageProps) {
  const t = getTranslations(language);
  const {
    profile,
    officialRequest,
    testAccountMode,
    mockOfficialRequest,
    isBusy,
    refreshProfile,
    logout,
  } = useAuth();
  const { showToast } = useToast();
  const isMockOfficial = testAccountMode === 'official_applicant';
  const activeRequest = isMockOfficial ? mockOfficialRequest : officialRequest;

  const departmentObj = activeRequest
    ? SAMPLE_CATEGORIES.find((c) => c.id === activeRequest.departmentId)
    : undefined;
  const centerLabel =
    activeRequest?.centerId === 'all_governorate'
      ? t.auth.officialForm.allGovernorate
      : SOHAG_CENTERS.find((c) => c.id === activeRequest?.centerId)?.name[language] ??
        activeRequest?.centerId;

  const handleRefresh = async () => {
    if (isMockOfficial) {
      if (activeRequest?.status === 'approved') {
        showToast({
          variant: 'success',
          title:
            language === 'ar'
              ? 'تم قبول الطلب التجريبي! جارٍ فتح لوحة المسؤول.'
              : 'Demo request approved! Opening Official Department dashboard.',
        });
        onNavigate('department');
      } else if (activeRequest?.status === 'rejected') {
        showToast({
          variant: 'warning',
          title:
            language === 'ar'
              ? 'تم رفض الطلب التجريبي من الإدارة العليا.'
              : 'Demo request was rejected by Super Admin.',
        });
      } else {
        showToast({
          variant: 'info',
          title: t.auth.pending.statusStillPending,
        });
      }
      return;
    }

    const nextRoute = await refreshProfile();
    if (nextRoute === 'pending-approval') {
      showToast({
        variant: 'info',
        title: t.auth.pending.statusStillPending,
      });
    } else {
      onNavigate(nextRoute);
    }
  };

  if (mode === 'suspended') {
    return (
      <div className="mx-auto max-w-lg px-4 py-20">
        <ScrollReveal variant="scale">
          <Card padding="lg" className="text-center space-y-5">
          <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-md bg-[#FDEEEC] dark:bg-[#2A1514] text-[#B42318] dark:text-[#F59C95]">
            <ShieldAlert className="h-6 w-6" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-[#B42318] dark:text-[#F59C95]">
              {t.auth.suspended.kicker}
            </p>
            <h1 className="text-xl font-bold text-[#4A2C1D] dark:text-[#FFFFFF]">
              {t.auth.suspended.title}
            </h1>
            <p className="text-sm text-[#4F3629] dark:text-[#EDE5D6] leading-relaxed">
              {t.auth.suspended.subtitle}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
            <Button variant="outline" onClick={() => onNavigate('landing')}>
              {t.auth.suspended.returnLanding}
            </Button>
            <Button
              variant="ghost"
              onClick={async () => {
                await logout();
                onNavigate('landing');
              }}
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>{t.auth.signOut}</span>
            </Button>
          </div>
          </Card>
        </ScrollReveal>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl px-4 sm:px-6 py-14 sm:py-20 space-y-6">
      <ScrollReveal variant="scale">
        <Card padding="lg" className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-md bg-[#FAF7F2] dark:bg-[#2C1C14] border border-[#D6C5AA]/50 text-[#7A4E2D] dark:text-[#D6C5AA] shrink-0">
              <Clock className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="space-y-1">
              <p className="text-xs font-semibold text-[#7A4E2D] dark:text-[#D6C5AA]">
                {t.auth.pending.kicker}
              </p>
              <h1 className="text-xl sm:text-2xl font-bold text-[#4A2C1D] dark:text-[#FFFFFF]">
                {t.auth.pending.title}
              </h1>
            </div>
          </div>
          <StatusBadge
            status={
              isMockOfficial && activeRequest?.status === 'approved'
                ? 'resolved'
                : isMockOfficial && activeRequest?.status === 'rejected'
                  ? 'rejected'
                  : 'review'
            }
            label={
              isMockOfficial && activeRequest?.status === 'approved'
                ? language === 'ar'
                  ? 'معتمد (تجريبي)'
                  : 'Approved (Demo)'
                : isMockOfficial && activeRequest?.status === 'rejected'
                  ? language === 'ar'
                    ? 'مرفوض (تجريبي)'
                    : 'Rejected (Demo)'
                  : t.auth.statuses.pending_approval
            }
          />
        </div>

        <p className="text-sm text-[#4F3629] dark:text-[#EDE5D6] leading-relaxed">
          {t.auth.pending.subtitle}
        </p>

        {activeRequest && (
          <div className="rounded-lg border border-[#D3C4AC] dark:border-[#3F2A1E] bg-[#FFFFFF] dark:bg-[#1A100B] p-5 space-y-4">
            <h2 className="text-xs font-semibold text-[#4A2C1D] dark:text-[#D6C5AA]">
              {t.auth.pending.summaryTitle}
            </h2>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div>
                <dt className="text-xs text-[#6E5242] dark:text-[#D9CBB5]">
                  {t.auth.pending.departmentLabel}
                </dt>
                <dd className="mt-0.5 font-medium text-[#2B1910] dark:text-[#FFFFFF]">
                  {departmentObj ? departmentObj.department[language] : activeRequest.departmentId}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#6E5242] dark:text-[#D9CBB5]">
                  {t.auth.pending.centerLabel}
                </dt>
                <dd className="mt-0.5 font-medium text-[#2B1910] dark:text-[#FFFFFF]">
                  {centerLabel}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#6E5242] dark:text-[#D9CBB5]">
                  {t.auth.pending.jobTitleLabel}
                </dt>
                <dd className="mt-0.5 font-medium text-[#2B1910] dark:text-[#FFFFFF]">
                  {activeRequest.jobTitle}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#6E5242] dark:text-[#D9CBB5]">
                  {t.auth.pending.statusLabel}
                </dt>
                <dd className="mt-0.5 font-medium text-[#2B1910] dark:text-[#FFFFFF]">
                  {isMockOfficial
                    ? `${t.auth.roles.citizen} · ${
                        activeRequest.status === 'approved'
                          ? language === 'ar'
                            ? 'معتمد'
                            : 'Approved'
                          : activeRequest.status === 'rejected'
                            ? language === 'ar'
                              ? 'مرفوض'
                              : 'Rejected'
                            : t.auth.statuses.pending_approval
                      }`
                    : `${profile ? t.auth.roles[profile.role] : t.auth.roles.citizen} · ${t.auth.statuses.pending_approval}`}
                </dd>
              </div>
            </dl>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E0D5C1] dark:border-[#3F2A1E]">
          <div className="flex flex-wrap items-center gap-2.5">
            <Button variant="primary" size="sm" disabled={isBusy} onClick={() => void handleRefresh()}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.auth.pending.refreshStatus}</span>
            </Button>
            <Button variant="outline" size="sm" onClick={() => onNavigate('landing')}>
              {t.auth.pending.returnLanding}
            </Button>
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
        </Card>
      </ScrollReveal>
    </div>
  );
}
