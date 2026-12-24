import { useState } from 'react';
import { Building2, Map, ShieldCheck, Smartphone } from 'lucide-react';
import {
  Button,
  Card,
  EmptyState,
  Modal,
  SkeletonTableRows,
  StatusBadge,
} from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/useToast';
import { getTranslations } from '../localization';
import type { AppShellRoute, Language } from '../types';

interface ShellPreviewProps {
  language: Language;
  onNavigate: (route: AppShellRoute) => void;
}

function ShellSwitcherBar({
  language,
  active,
  onNavigate,
}: {
  language: Language;
  active: AppShellRoute;
  onNavigate: (route: AppShellRoute) => void;
}) {
  const t = getTranslations(language);
  const options: Array<{ id: AppShellRoute; label: string }> = [
    { id: 'citizen', label: t.footer.citizenPortal },
    { id: 'department', label: t.footer.departmentDashboard },
    { id: 'admin', label: t.footer.adminConsole },
    { id: 'ui-kit', label: t.footer.uiKit },
  ];

  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#D6C5AA] dark:border-[#6B482F] bg-[#FAF7F2] dark:bg-[#2C1C14] px-4 py-2.5">
      <p className="text-xs font-medium text-[#633D21] dark:text-[#E4D7C3]">
        {t.shells.previewBanner}
      </p>
      <div className="flex flex-wrap items-center gap-1.5">
        {options.map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => onNavigate(opt.id)}
            className={`rounded px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              active === opt.id
                ? 'bg-[#4A2C1D] text-[#FFFFFF] dark:bg-[#D6C5AA] dark:text-[#2B1910]'
                : 'text-[#633D21] dark:text-[#F5F0E6] hover:bg-black/5 dark:hover:bg-white/10'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function CitizenShellPreview({ language, onNavigate }: ShellPreviewProps) {
  const t = getTranslations(language);
  const { profile } = useAuth();
  const { showToast } = useToast();

  return (
    <div className="space-y-6">
      <ShellSwitcherBar language={language} active="citizen" onNavigate={onNavigate} />

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-[#4A2C1D] dark:text-[#FFFFFF]">
            {t.shells.citizen.title}
          </h1>
          <p className="text-sm text-[#4F3629] dark:text-[#EDE5D6]">
            {t.shells.citizen.subtitle}
          </p>
          {profile && (
            <div className="pt-1 flex flex-wrap items-center gap-2 text-xs text-[#4F3629] dark:text-[#D9CBB5]">
              <span className="font-semibold text-[#2B1910] dark:text-[#FFFFFF]">
                {profile.displayName}
              </span>
              <span aria-hidden="true">·</span>
              <span>{t.auth.roles[profile.role]}</span>
              <StatusBadge status="resolved" label={t.auth.statuses[profile.status]} />
            </div>
          )}
        </div>

        {profile?.role === 'citizen' && profile.status === 'active' && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => onNavigate('official-request')}
          >
            {t.auth.onboarding.officialCta}
          </Button>
        )}
      </div>

      <EmptyState
        icon={Smartphone}
        title={t.shells.citizen.emptyTitle}
        description={t.shells.citizen.emptyDescription}
        action={
          <Button
            variant="accent"
            onClick={() =>
              showToast({
                variant: 'info',
                title: t.modals.toastPreviewTitle,
                description: t.modals.toastPreviewBody,
              })
            }
          >
            {t.shells.citizen.emptyAction}
          </Button>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <h2 className="text-base font-semibold text-[#4A2C1D] dark:text-[#FFFFFF]">
            {t.shells.citizen.card1Title}
          </h2>
          <p className="mt-1.5 text-sm text-[#4F3629] dark:text-[#EDE5D6]">
            {t.shells.citizen.card1Desc}
          </p>
        </Card>
        <Card>
          <div className="flex items-start gap-3">
            <Map className="h-5 w-5 text-[#4A2C1D] dark:text-[#D6C5AA] shrink-0 mt-0.5" />
            <div>
              <h2 className="text-base font-semibold text-[#4A2C1D] dark:text-[#FFFFFF]">
                {t.shells.citizen.card2Title}
              </h2>
              <p className="mt-1.5 text-sm text-[#4F3629] dark:text-[#EDE5D6]">
                {t.shells.citizen.card2Desc}
              </p>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}

export function DepartmentShellPreview({ language, onNavigate }: ShellPreviewProps) {
  const t = getTranslations(language);
  const [showSkeleton, setShowSkeleton] = useState(false);

  return (
    <div className="space-y-6">
      <ShellSwitcherBar language={language} active="department" onNavigate={onNavigate} />

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-[#4A2C1D] dark:text-[#FFFFFF]">
            {t.shells.department.title}
          </h1>
          <p className="text-sm text-[#4F3629] dark:text-[#EDE5D6]">
            {t.shells.department.subtitle}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => setShowSkeleton((s) => !s)}>
          {t.shells.department.toggleSkeleton}
        </Button>
      </div>

      {showSkeleton ? (
        <SkeletonTableRows rows={5} />
      ) : (
        <EmptyState
          icon={Building2}
          title={t.shells.department.emptyTitle}
          description={t.shells.department.emptyDescription}
          action={
            <Button variant="primary" onClick={() => setShowSkeleton(true)}>
              {t.shells.department.emptyAction}
            </Button>
          }
        />
      )}
    </div>
  );
}

export function AdminShellPreview({ language, onNavigate }: ShellPreviewProps) {
  const t = getTranslations(language);
  const [modalOpen, setModalOpen] = useState(false);

  return (
    <div className="space-y-6">
      <ShellSwitcherBar language={language} active="admin" onNavigate={onNavigate} />

      <div className="space-y-1">
        <h1 className="text-2xl font-bold text-[#4A2C1D] dark:text-[#FFFFFF]">
          {t.shells.admin.title}
        </h1>
        <p className="text-sm text-[#4F3629] dark:text-[#EDE5D6]">
          {t.shells.admin.subtitle}
        </p>
      </div>

      <EmptyState
        icon={ShieldCheck}
        title={t.shells.admin.emptyTitle}
        description={t.shells.admin.emptyDescription}
        action={
          <Button variant="primary" onClick={() => setModalOpen(true)}>
            {t.shells.admin.emptyAction}
          </Button>
        }
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={t.shells.admin.title}
        description={t.shells.previewBanner}
        footer={
          <Button variant="primary" size="sm" onClick={() => setModalOpen(false)}>
            {t.modals.reportCancel}
          </Button>
        }
      >
        <p>{t.shells.admin.emptyDescription}</p>
      </Modal>
    </div>
  );
}
