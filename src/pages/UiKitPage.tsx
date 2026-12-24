import { useState } from 'react';
import { ArrowLeft, ArrowRight, Layers } from 'lucide-react';
import {
  Button,
  Card,
  DataTable,
  EmptyState,
  Input,
  Modal,
  ScrollReveal,
  Select,
  Skeleton,
  SkeletonTableRows,
  StatusBadge,
  Textarea,
  type TableColumn,
} from '../components/ui';
import { useToast } from '../hooks/useToast';
import { getTranslations } from '../localization';
import { SAMPLE_ISSUES, SOHAG_CENTERS } from '../services/previewData';
import type { AppShellRoute, IssueStatus, Language, SampleIssuePreview } from '../types';

interface UiKitPageProps {
  language: Language;
  onNavigate: (route: AppShellRoute) => void;
}

export function UiKitPage({ language, onNavigate }: UiKitPageProps) {
  const t = getTranslations(language);
  const { showToast } = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const BackIcon = language === 'ar' ? ArrowRight : ArrowLeft;

  const statuses: IssueStatus[] = [
    'submitted',
    'review',
    'in_progress',
    'resolved',
    'rejected',
  ];

  const columns: TableColumn<SampleIssuePreview>[] = [
    {
      key: 'code',
      header: t.stats.columns.code,
      render: (row) => <span className="font-mono text-xs font-semibold">{row.code}</span>,
    },
    {
      key: 'issue',
      header: t.stats.columns.issue,
      render: (row) => <span>{row.title[language]}</span>,
    },
    {
      key: 'status',
      header: t.stats.columns.status,
      render: (row) => <StatusBadge status={row.status} label={t.status[row.status]} />,
    },
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12 space-y-10">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E0D5C1] dark:border-[#3F2A1E] pb-6">
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={() => onNavigate('landing')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4A2C1D] dark:text-[#D6C5AA] hover:underline cursor-pointer"
          >
            <BackIcon className="h-3.5 w-3.5" />
            <span>{t.shells.backHome}</span>
          </button>
          <h1 className="text-3xl font-bold text-[#4A2C1D] dark:text-[#FFFFFF]">
            {t.shells.uiKit.title}
          </h1>
          <p className="text-sm text-[#4F3629] dark:text-[#EDE5D6]">
            {t.shells.uiKit.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => onNavigate('citizen')}>
            {t.footer.citizenPortal}
          </Button>
          <Button variant="outline" size="sm" onClick={() => onNavigate('department')}>
            {t.footer.departmentDashboard}
          </Button>
          <Button variant="outline" size="sm" onClick={() => onNavigate('admin')}>
            {t.footer.adminConsole}
          </Button>
        </div>
      </div>

      {/* Buttons */}
      <ScrollReveal>
        <Card className="space-y-4">
          <h2 className="text-lg font-semibold">{t.shells.uiKit.buttons}</h2>
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="primary">{t.shells.uiKit.btnPrimary}</Button>
            <Button variant="secondary">{t.shells.uiKit.btnSecondary}</Button>
            <Button variant="accent">{t.shells.uiKit.btnAccent}</Button>
            <Button variant="outline">{t.shells.uiKit.btnOutline}</Button>
            <Button variant="ghost">{t.shells.uiKit.btnGhost}</Button>
            <Button variant="danger">{t.shells.uiKit.btnDanger}</Button>
          </div>
        </Card>
      </ScrollReveal>

      {/* Status Badges */}
      <ScrollReveal delayMs={45}>
        <Card className="space-y-4">
          <h2 className="text-lg font-semibold">{t.shells.uiKit.badges}</h2>
          <div className="flex flex-wrap items-center gap-2.5">
            {statuses.map((s) => (
              <StatusBadge key={s} status={s} label={t.status[s]} />
            ))}
          </div>
        </Card>
      </ScrollReveal>

      {/* Inputs & Selects */}
      <ScrollReveal delayMs={60}>
        <Card className="space-y-4">
          <h2 className="text-lg font-semibold">{t.shells.uiKit.inputs}</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input
              label={t.shells.uiKit.inputLabel}
              placeholder={t.shells.uiKit.inputPlaceholder}
              hint={t.shells.uiKit.inputHint}
            />
            <Select
              label={t.modals.reportCenterLabel}
              options={SOHAG_CENTERS.slice(0, 6).map((c) => ({
                value: c.id,
                label: c.name[language],
              }))}
            />
            <Input
              label={t.shells.uiKit.inputErrorLabel}
              defaultValue="010123"
              error={t.shells.uiKit.inputErrorMsg}
            />
            <Textarea
              label={t.modals.reportSummaryLabel}
              placeholder={t.modals.reportSummaryPlaceholder}
            />
          </div>
        </Card>
      </ScrollReveal>

      {/* Modals, Toasts & Empty States */}
      <ScrollReveal delayMs={60}>
        <Card className="space-y-5">
        <h2 className="text-lg font-semibold">{t.shells.uiKit.feedback}</h2>
        <div className="flex flex-wrap items-center gap-2.5">
          <Button variant="primary" size="sm" onClick={() => setModalOpen(true)}>
            {t.shells.uiKit.triggerModal}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              showToast({
                variant: 'info',
                title: t.shells.uiKit.triggerToastInfo,
                description: t.modals.toastPreviewBody,
              })
            }
          >
            {t.shells.uiKit.triggerToastInfo}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              showToast({
                variant: 'success',
                title: t.shells.uiKit.triggerToastSuccess,
                description: t.modals.toastPreviewBody,
              })
            }
          >
            {t.shells.uiKit.triggerToastSuccess}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              showToast({
                variant: 'warning',
                title: t.shells.uiKit.triggerToastWarning,
                description: t.modals.toastPreviewBody,
              })
            }
          >
            {t.shells.uiKit.triggerToastWarning}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              showToast({
                variant: 'error',
                title: t.shells.uiKit.triggerToastError,
                description: t.modals.toastPreviewBody,
              })
            }
          >
            {t.shells.uiKit.triggerToastError}
          </Button>
        </div>

        <EmptyState
          icon={Layers}
          title={t.shells.citizen.emptyTitle}
          description={t.shells.citizen.emptyDescription}
        />
        </Card>
      </ScrollReveal>

      {/* Skeletons & Table */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ScrollReveal>
          <div className="space-y-3">
            <h2 className="text-lg font-semibold text-[#4A2C1D] dark:text-[#FFFFFF]">
              {t.shells.uiKit.skeletons}
            </h2>
            <Skeleton className="h-5 w-40" />
            <SkeletonTableRows rows={3} />
          </div>
        </ScrollReveal>
        <ScrollReveal delayMs={60}>
          <div className="space-y-3">
            <h2 className="text-lg font-semibold text-[#4A2C1D] dark:text-[#FFFFFF]">
              {t.shells.uiKit.tables}
            </h2>
            <DataTable
              columns={columns}
              rows={SAMPLE_ISSUES.slice(0, 4)}
              rowKey={(r) => r.id}
            />
          </div>
        </ScrollReveal>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={t.shells.uiKit.title}
        description={t.shells.previewBanner}
        footer={
          <Button size="sm" variant="primary" onClick={() => setModalOpen(false)}>
            {t.modals.reportCancel}
          </Button>
        }
      >
        <p>{t.shells.uiKit.subtitle}</p>
      </Modal>
    </div>
  );
}
