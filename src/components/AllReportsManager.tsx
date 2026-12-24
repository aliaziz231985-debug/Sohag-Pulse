import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Inbox,
  MessageSquare,
  Search,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { PrivateReportChat } from './PrivateReportChat';
import {
  Button,
  Card,
  EmptyState,
  Modal,
  ScrollReveal,
  Select,
  StatusBadge,
  Textarea,
} from './ui';
import { useNotifications } from '../hooks/useNotifications';
import { useToast } from '../hooks/useToast';
import { adminUpdateOrRouteReport } from '../services/adminService';
import { getDistrictName, getVillageName } from '../services/geographicData';
import {
  OFFICIAL_DEPARTMENT_CATEGORIES,
  SAMPLE_CATEGORIES,
  SOHAG_CENTERS,
} from '../services/previewData';
import { toMillis } from '../services/reportService';
import { StoredFileLink, StoredImage } from './StoredAttachment';
import { isSafeFileUrl } from '../utilities/url';
import type {
  CivicReport,
  IssueCategoryId,
  IssueStatus,
  Language,
  ReportStatus,
} from '../types';
import { cn } from '../utilities/cn';

interface AllReportsManagerProps {
  language: Language;
  reports: CivicReport[];
  actor: { uid: string; email: string; name: string };
  initialCategoryFilter?: 'all' | IssueCategoryId | 'unassigned';
  needsRoutingSetup?: boolean;
  setupBusy?: boolean;
  onSetupDepartmentsAndRouting?: () => Promise<void>;
  onOpenDeptConsole?: (deptId: IssueCategoryId) => void;
  initialReportId?: string | null;
  initialReportTab?: 'details' | 'chat';
  onClearInitialReportId?: () => void;
}

function mapStatusBadge(status: ReportStatus): IssueStatus {
  if (status === 'under_review' || status === 'reopened') return 'review';
  if (status === 'assigned') return 'in_progress';
  return status;
}

function statusLabel(status: ReportStatus, isAr: boolean): string {
  if (isAr) {
    return {
      submitted: 'مُرسَل',
      under_review: 'قيد المراجعة',
      assigned: 'مُسند',
      in_progress: 'جارٍ التنفيذ',
      resolved: 'تم الحل',
      reopened: 'معاد فتحه',
      rejected: 'مرفوض',
    }[status];
  }
  return {
    submitted: 'Submitted',
    under_review: 'Under Review',
    assigned: 'Assigned',
    in_progress: 'In Progress',
    resolved: 'Resolved',
    reopened: 'Reopened',
    rejected: 'Rejected',
  }[status];
}

function formatDate(value: unknown, language: Language): string {
  const ms = toMillis(value);
  if (!ms) return language === 'ar' ? 'الآن' : 'Just now';
  return new Date(ms).toLocaleString(language === 'ar' ? 'ar-EG' : 'en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatAge(value: unknown, isAr: boolean): string {
  const ms = toMillis(value);
  if (!ms) return isAr ? 'الآن' : 'now';
  const hrs = Math.max(0, Math.floor((Date.now() - ms) / (1000 * 60 * 60)));
  if (hrs < 1) return isAr ? 'أقل من ساعة' : '<1h ago';
  if (hrs < 24) return isAr ? `منذ ${hrs} س` : `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return isAr ? `منذ ${days} ي` : `${days}d ago`;
}

export function AllReportsManager({
  language,
  reports,
  actor,
  initialCategoryFilter = 'all',
  needsRoutingSetup = false,
  setupBusy = false,
  onSetupDepartmentsAndRouting,
  onOpenDeptConsole,
  initialReportId,
  initialReportTab = 'details',
  onClearInitialReportId,
}: AllReportsManagerProps) {
  const isAr = language === 'ar';
  const { showToast } = useToast();
  const { notifyAction, suppressReportEvent } = useNotifications();

  const [categoryFilter, setCategoryFilter] = useState<'all' | IssueCategoryId | 'unassigned'>(
    initialCategoryFilter
  );
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'open' | 'under_review' | 'assigned' | 'in_progress' | 'resolved' | 'rejected'
  >('all');
  const [districtFilter, setDistrictFilter] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');

  // Modal state
  const [selectedReport, setSelectedReport] = useState<CivicReport | null>(null);
  const [modalTab, setModalTab] = useState<'details' | 'chat'>('details');
  const [editDept, setEditDept] = useState<IssueCategoryId | 'unassigned'>('roads');
  const [editStatus, setEditStatus] = useState<ReportStatus>('in_progress');
  const [resolutionNote, setResolutionNote] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');
  const [historyNote, setHistoryNote] = useState('');
  const [savingId, setSavingId] = useState<string | null>(null);

  useEffect(() => {
    setCategoryFilter(initialCategoryFilter);
  }, [initialCategoryFilter]);

  useEffect(() => {
    if (!initialReportId || reports.length === 0) return;
    const match = reports.find((r) => r.id === initialReportId);
    if (match) {
      openReportModal(match, initialReportTab);
      onClearInitialReportId?.();
    }
  }, [initialReportId, initialReportTab, reports, onClearInitialReportId]);

  const openReportModal = (rep: CivicReport, tab: 'details' | 'chat' = 'details') => {
    setSelectedReport(rep);
    setModalTab(tab);
    setEditDept(rep.departmentId);
    setEditStatus(rep.status);
    setResolutionNote(rep.resolutionNote || '');
    setRejectionReason(rep.rejectionReason || '');
    setHistoryNote('');
  };

  // Category counts across all 7 official sectors + unassigned/other
  const categoryStats = useMemo(() => {
    const map = new Map<string, { total: number; open: number; solved: number }>();
    for (const c of OFFICIAL_DEPARTMENT_CATEGORIES) {
      map.set(c.id, { total: 0, open: 0, solved: 0 });
    }
    map.set('unassigned', { total: 0, open: 0, solved: 0 });
    map.set('other', { total: 0, open: 0, solved: 0 });

    for (const r of reports) {
      const bucketKey = r.departmentId === 'unassigned' ? 'unassigned' : r.category || r.departmentId;
      const bucket = map.get(bucketKey) ?? { total: 0, open: 0, solved: 0 };
      bucket.total += 1;
      if (r.status === 'resolved') {
        bucket.solved += 1;
      } else if (r.status !== 'rejected') {
        bucket.open += 1;
      }
      map.set(bucketKey, bucket);
    }

    const totalOpen = reports.filter((r) => r.status !== 'resolved' && r.status !== 'rejected').length;
    const totalSolved = reports.filter((r) => r.status === 'resolved').length;
    return {
      map,
      total: reports.length,
      totalOpen,
      totalSolved,
      unassignedCount: map.get('unassigned')?.total ?? 0,
      otherCount: map.get('other')?.total ?? 0,
    };
  }, [reports]);

  const filteredReports = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return reports.filter((r) => {
      if (categoryFilter === 'unassigned') {
        if (r.departmentId !== 'unassigned') return false;
      } else if (categoryFilter !== 'all') {
        if (r.category !== categoryFilter && r.departmentId !== categoryFilter) return false;
      }

      if (statusFilter === 'open') {
        if (r.status === 'resolved' || r.status === 'rejected') return false;
      } else if (statusFilter !== 'all') {
        if (r.status !== statusFilter) return false;
      }

      if (districtFilter !== 'all') {
        if ((r.districtId || r.centerId) !== districtFilter) return false;
      }

      if (q) {
        const hay = [
          r.referenceNumber,
          r.title,
          r.description,
          r.ownerName,
          r.locationText,
          r.category,
          r.departmentId,
          getDistrictName(r.districtId || r.centerId, 'en'),
          getDistrictName(r.districtId || r.centerId, 'ar'),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });
  }, [reports, categoryFilter, statusFilter, districtFilter, searchTerm]);

  const handleQuickMarkSolved = async (rep: CivicReport) => {
    if (rep.status === 'resolved') return;
    setSavingId(rep.id);
    try {
      const targetDept = rep.departmentId === 'unassigned' ? rep.category : rep.departmentId;
      suppressReportEvent(rep.id);
      await adminUpdateOrRouteReport({
        actor,
        report: rep,
        departmentId: targetDept,
        nextStatus: 'resolved',
        resolutionNote: rep.resolutionNote || (isAr ? 'تم الحل والمراجعة من الإدارة العليا.' : 'Marked as solved by Super Admin.'),
        note: `Marked as solved by Super Admin (${actor.email}).`,
      });
      notifyAction({
        type: 'report_resolved',
        variant: 'success',
        titleEn: `Report ${rep.referenceNumber} resolved`,
        titleAr: `تم حل البلاغ ${rep.referenceNumber}`,
        bodyEn: 'Citizen notified.',
        bodyAr: 'تم إشعار المواطن.',
        targetRoute: 'admin',
        targetTab: 'reports',
        targetReportId: rep.id,
      });
      if (selectedReport?.id === rep.id) {
        setSelectedReport({ ...rep, status: 'resolved', departmentId: targetDept });
        setEditStatus('resolved');
      }
    } catch {
      showToast({
        variant: 'error',
        title: isAr ? 'تعذر تحديث البلاغ' : 'Failed to update report',
      });
    } finally {
      setSavingId(null);
    }
  };

  const handleSaveModalChanges = async () => {
    if (!selectedReport) return;
    if (editStatus === 'rejected' && rejectionReason.trim().length < 5) {
      showToast({
        variant: 'warning',
        title: isAr ? 'يرجى كتابة سبب الرفض (5 أحرف على الأقل)' : 'Enter a rejection reason (min 5 chars)',
      });
      return;
    }
    setSavingId(selectedReport.id);
    try {
      suppressReportEvent(selectedReport.id);
      await adminUpdateOrRouteReport({
        actor,
        report: selectedReport,
        departmentId: editDept,
        nextStatus: editStatus,
        note: historyNote,
        resolutionNote,
        rejectionReason,
      });
      notifyAction({
        type: editStatus === 'resolved' ? 'report_resolved' : 'status_change',
        variant: 'success',
        titleEn: `Report ${selectedReport.referenceNumber} updated`,
        titleAr: `تم تحديث البلاغ ${selectedReport.referenceNumber}`,
        bodyEn: `Status: ${editStatus.replace('_', ' ')} · Dept: ${editDept}`,
        bodyAr: `الحالة: ${statusLabel(editStatus, true)} · القطاع: ${editDept}`,
        targetRoute: 'admin',
        targetTab: 'reports',
        targetReportId: selectedReport.id,
      });
      setSelectedReport(null);
    } catch {
      showToast({
        variant: 'error',
        title: isAr ? 'فشل حفظ التعديلات' : 'Failed to save changes',
      });
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Auto-routing setup prompt if not initialized yet */}
      {needsRoutingSetup && onSetupDepartmentsAndRouting && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-[#D6C5AA]/60 bg-[#F5F0E6] dark:bg-[#21150F] px-4 py-3.5">
          <div className="space-y-0.5">
            <p className="text-sm font-semibold text-[#4A2C1D] dark:text-[#FFFFFF] inline-flex items-center gap-1.5">
              <Sparkles className="h-4 w-4 text-[#7A4E2D] dark:text-[#D6C5AA]" aria-hidden="true" />
              <span>
                {isAr
                  ? 'فعّل التوجيه التلقائي للقطاعات السبعة الرسمية'
                  : 'Activate auto-routing for all 7 official departments'}
              </span>
            </p>
            <p className="text-xs text-[#4F3629] dark:text-[#D9CBB5]">
              {isAr
                ? 'سيتم تهيئة الجهات السبع وقواعد التوجيه ليصل كل بلاغ جديد مباشرةً لمسؤول قطاعه.'
                : 'Seeds the 7 departments, categories, districts, and routing rules so new citizen reports go straight to the right official.'}
            </p>
          </div>
          <Button
            variant="accent"
            size="sm"
            disabled={setupBusy}
            onClick={() => void onSetupDepartmentsAndRouting()}
          >
            {setupBusy
              ? isAr
                ? 'جارٍ التفعيل...'
                : 'Activating...'
              : isAr
                ? 'تفعيل القطاعات السبعة الآن'
                : 'Activate 7 Departments'}
          </Button>
        </div>
      )}

      {/* 7 Official Categories Quick-Jump Grid */}
      <ScrollReveal variant="scale">
        <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-2.5">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={cn(
              'min-w-0 rounded-lg border p-3 text-start transition-colors cursor-pointer space-y-1',
              categoryFilter === 'all'
                ? 'border-[#4A2C1D] bg-[#4A2C1D] text-[#FFFFFF] dark:border-[#D6C5AA] dark:bg-[#D6C5AA] dark:text-[#2B1910]'
                : 'border-[#E0D5C1] bg-[#F5F0E6] text-[#2B1910] hover:border-[#D6C5AA] dark:border-[#3F2A1E] dark:bg-[#21150F] dark:text-[#FFFFFF]'
            )}
          >
            <p className="text-[11px] font-semibold truncate">
              {isAr ? 'جميع الطلبات' : 'All Requests'}
            </p>
            <p className="text-2xl font-bold tabular-nums">{categoryStats.total}</p>
            <p
              className={cn(
                'text-[10px] tabular-nums',
                categoryFilter === 'all'
                  ? 'text-[#F5F0E6] dark:text-[#2B1910]/80'
                  : 'text-[#6E5242] dark:text-[#C0B099]'
              )}
            >
              {categoryStats.totalOpen} {isAr ? 'مفتوح' : 'open'} · {categoryStats.totalSolved}{' '}
              {isAr ? 'محلول' : 'solved'}
            </p>
          </button>

          {OFFICIAL_DEPARTMENT_CATEGORIES.map((cat) => {
            const st = categoryStats.map.get(cat.id) ?? { total: 0, open: 0, solved: 0 };
            const active = categoryFilter === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoryFilter(cat.id)}
                className={cn(
                  'min-w-0 rounded-lg border p-3 text-start transition-colors cursor-pointer space-y-1',
                  active
                    ? 'border-[#D6C5AA] bg-[#4A2C1D] text-[#FFFFFF] dark:bg-[#D6C5AA] dark:text-[#2B1910]'
                    : 'border-[#E0D5C1] bg-[#F5F0E6] text-[#2B1910] hover:border-[#D6C5AA] dark:border-[#3F2A1E] dark:bg-[#21150F] dark:text-[#FFFFFF]'
                )}
              >
                <p className="text-[11px] font-semibold truncate" title={cat.name[language]}>
                  {cat.name[language]}
                </p>
                <p className="text-2xl font-bold tabular-nums">{st.total}</p>
                <p
                  className={cn(
                    'text-[10px] tabular-nums',
                    active
                      ? 'text-[#F5F0E6] dark:text-[#2B1910]/80'
                      : 'text-[#6E5242] dark:text-[#C0B099]'
                  )}
                >
                  {st.open} {isAr ? 'مفتوح' : 'open'} · {st.solved} {isAr ? 'محلول' : 'solved'}
                </p>
              </button>
            );
          })}
        </div>
      </ScrollReveal>

      {/* Extra quick chips for Unassigned / Other + Open Selected Dept Console */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {categoryStats.unassignedCount > 0 && (
            <button
              type="button"
              onClick={() => setCategoryFilter('unassigned')}
              className={cn(
                'rounded-md border px-2.5 py-1 text-xs font-medium cursor-pointer',
                categoryFilter === 'unassigned'
                  ? 'border-[#9A5B04] bg-[#FDF6E8] text-[#9A5B04] dark:bg-[#2A2112] dark:text-[#F4C46A]'
                  : 'border-[#E0D5C1] bg-[#F5F0E6] text-[#4F3629] dark:border-[#3F2A1E] dark:bg-[#21150F] dark:text-[#D9CBB5]'
              )}
            >
              {isAr ? 'غير موجه' : 'Unassigned'} ({categoryStats.unassignedCount})
            </button>
          )}
          {categoryStats.otherCount > 0 && (
            <button
              type="button"
              onClick={() => setCategoryFilter('other')}
              className={cn(
                'rounded-md border px-2.5 py-1 text-xs font-medium cursor-pointer',
                categoryFilter === 'other'
                  ? 'border-[#4A2C1D] bg-[#4A2C1D] text-[#FFFFFF] dark:border-[#D6C5AA] dark:bg-[#D6C5AA] dark:text-[#2B1910]'
                  : 'border-[#E0D5C1] bg-[#F5F0E6] text-[#4F3629] dark:border-[#3F2A1E] dark:bg-[#21150F] dark:text-[#D9CBB5]'
              )}
            >
              {isAr ? 'أخرى' : 'Other'} ({categoryStats.otherCount})
            </button>
          )}
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#4A2C1D] dark:text-[#D6C5AA] px-1">
            <span className="h-2 w-2 rounded-full bg-[#D6C5AA] animate-pulse" aria-hidden="true" />
            <span>{isAr ? 'تحديث فوري مباشر' : 'Live real-time list'}</span>
          </span>
        </div>

        {categoryFilter !== 'all' &&
          categoryFilter !== 'unassigned' &&
          categoryFilter !== 'other' &&
          onOpenDeptConsole && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => onOpenDeptConsole(categoryFilter)}
            >
              <span>
                {isAr ? 'فتح لوحة هذا القطاع' : 'Open Department Console'}
              </span>
              <ArrowRight className={cn('h-3.5 w-3.5', isAr && 'rotate-180')} aria-hidden="true" />
            </Button>
          )}
      </div>

      {/* Filter & Search Bar */}
      <ScrollReveal delayMs={40}>
        <Card padding="sm" className="space-y-3">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-[#856856] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={
                isAr
                  ? 'بحث سريع بالرقم المرجعي، العنوان، المواطن، المركز أو الموقع...'
                  : 'Instant search by ref #, title, citizen name, district, or location...'
              }
              className="h-10 w-full rounded-md border border-[#D3C4AC] dark:border-[#4D3426] bg-[#FFFFFF] dark:bg-[#1A100B] ps-9 pe-3 text-sm text-[#2B1910] dark:text-[#FFFFFF] placeholder:text-[#856856] focus:outline-none focus:ring-2 focus:ring-[#D6C5AA]/50"
            />
          </div>
          <div className="w-full md:w-52">
            <Select
              value={districtFilter}
              onChange={(e) => setDistrictFilter(e.target.value)}
              options={[
                { value: 'all', label: isAr ? 'كل مراكز سوهاج' : 'All Sohag Districts' },
                ...SOHAG_CENTERS.map((c) => ({ value: c.id, label: c.name[language] })),
              ]}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: isAr ? 'الكل' : 'All' },
              { id: 'open', label: isAr ? 'المفتوحة فقط' : 'Open' },
              { id: 'assigned', label: isAr ? 'مُسندة' : 'Assigned' },
              { id: 'in_progress', label: isAr ? 'جارٍ التنفيذ' : 'In Progress' },
              { id: 'under_review', label: isAr ? 'قيد المراجعة' : 'Under Review' },
              { id: 'resolved', label: isAr ? 'محلولة' : 'Solved' },
              { id: 'rejected', label: isAr ? 'مرفوضة' : 'Rejected' },
            ] as const
          ).map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setStatusFilter(pill.id)}
              className={cn(
                'rounded px-2.5 py-1 text-xs font-medium cursor-pointer transition-colors whitespace-nowrap',
                statusFilter === pill.id
                  ? 'bg-[#4A2C1D] text-[#FFFFFF] dark:bg-[#D6C5AA] dark:text-[#2B1910]'
                  : 'text-[#4F3629] dark:text-[#D9CBB5] hover:bg-[#EDE5D6] dark:hover:bg-[#2C1C14]'
              )}
            >
              {pill.label}
            </button>
          ))}
          <span className="ms-auto text-xs text-[#6E5242] dark:text-[#C0B099] tabular-nums">
            {filteredReports.length} / {reports.length} {isAr ? 'بلاغ' : 'reports'}
          </span>
        </div>
      </Card>
      </ScrollReveal>

      {/* Organized Reports Table */}
      {filteredReports.length === 0 ? (
        <EmptyState
          icon={Inbox}
          title={isAr ? 'لا توجد بلاغات مطابقة للتصفية' : 'No citizen reports match your filter'}
          description={
            isAr
              ? 'ستظهر جميع بلاغات المواطنين هنا فور إرسالها وتُصنَّف تلقائياً ضمن القطاعات السبعة.'
              : 'All citizen problem submissions appear here in real time, organized by the 7 official categories.'
          }
        />
      ) : (
        <>
          {/* Mobile Card View */}
          <div className="md:hidden space-y-3">
            {filteredReports.map((rep, idx) => {
              const catMeta = SAMPLE_CATEGORIES.find((c) => c.id === rep.category);
              const deptMeta = SAMPLE_CATEGORIES.find((c) => c.id === rep.departmentId);
              const busy = savingId === rep.id;
              return (
                <ScrollReveal key={rep.id} variant="scale" delayMs={Math.min(idx, 5) * 40}>
                  <Card padding="md" className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-[#4A2C1D] dark:text-[#D6C5AA]">
                      {rep.referenceNumber}
                    </span>
                    <StatusBadge
                      status={mapStatusBadge(rep.status)}
                      label={statusLabel(rep.status, isAr)}
                    />
                  </div>
                  <div className="space-y-1 min-w-0">
                    <h3 className="text-sm font-semibold text-[#2B1910] dark:text-[#FFFFFF] break-words">
                      {rep.title}
                    </h3>
                    <p className="text-xs text-[#4F3629] dark:text-[#EDE5D6]">
                      {catMeta ? catMeta.name[language] : rep.category} ·{' '}
                      {rep.departmentId === 'unassigned'
                        ? isAr
                          ? 'غير موجه بعد'
                          : 'Unassigned'
                        : deptMeta
                          ? deptMeta.department[language]
                          : rep.departmentId}
                    </p>
                    <p className="text-xs text-[#6E5242] dark:text-[#D9CBB5]">
                      {getDistrictName(rep.districtId || rep.centerId, language)}
                      {rep.villageId
                        ? ` / ${getVillageName(rep.districtId || rep.centerId, rep.villageId, language)}`
                        : ''}{' '}
                      · {rep.locationText}
                    </p>
                    <p className="text-[11px] text-[#6E5242] dark:text-[#C0B099]">
                      {rep.ownerName || '—'} · {formatAge(rep.createdAt, isAr)} ·{' '}
                      {formatDate(rep.createdAt, language)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#E0D5C1] dark:border-[#3F2A1E]">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => openReportModal(rep, 'chat')}
                    >
                      <MessageSquare className="h-3.5 w-3.5 text-[#4A2C1D] dark:text-[#D6C5AA]" aria-hidden="true" />
                      <span>{isAr ? 'محادثة' : 'Chat'}</span>
                    </Button>
                    {rep.status !== 'resolved' && rep.status !== 'rejected' && (
                      <Button
                        variant="accent"
                        size="sm"
                        disabled={busy}
                        onClick={() => void handleQuickMarkSolved(rep)}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{busy ? '...' : isAr ? 'تم الحل' : 'Solved'}</span>
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => openReportModal(rep, 'details')}
                    >
                      {isAr ? 'إدارة' : 'Manage'}
                    </Button>
                  </div>
                </Card>
                </ScrollReveal>
              );
            })}
          </div>

          {/* Desktop Table View */}
          <ScrollReveal variant="tilt" delayMs={50}>
          <div className="hidden md:block overflow-x-auto rounded-lg border border-[#E0D5C1] dark:border-[#3F2A1E] bg-[#F5F0E6] dark:bg-[#21150F]">
            <table className="w-full min-w-[920px] text-start border-collapse">
              <thead>
                <tr className="border-b border-[#E0D5C1] dark:border-[#3F2A1E] bg-[#4A2C1D] dark:bg-[#2E1A10] text-[11px] font-semibold uppercase tracking-wide text-[#FFFFFF]">
                  <th className="px-3.5 py-2.5 text-start">{isAr ? 'المرجع' : 'Ref #'}</th>
                  <th className="px-3.5 py-2.5 text-start">{isAr ? 'القطاع / الإدارة' : 'Category & Dept'}</th>
                  <th className="px-3.5 py-2.5 text-start">{isAr ? 'المشكلة والموقع' : 'Problem & Location'}</th>
                  <th className="px-3.5 py-2.5 text-start">{isAr ? 'المواطن' : 'Citizen'}</th>
                  <th className="px-3.5 py-2.5 text-start">{isAr ? 'الحالة' : 'Status'}</th>
                  <th className="px-3.5 py-2.5 text-start">{isAr ? 'الوقت' : 'Submitted'}</th>
                  <th className="px-3.5 py-2.5 text-end">{isAr ? 'إجراءات سريعة' : 'Quick Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6DCCB] dark:divide-[#3F2A1E] text-xs">
                {filteredReports.map((rep) => {
                  const catMeta = SAMPLE_CATEGORIES.find((c) => c.id === rep.category);
                  const deptMeta = SAMPLE_CATEGORIES.find((c) => c.id === rep.departmentId);
                  const busy = savingId === rep.id;
                  return (
                    <tr
                      key={rep.id}
                      className="hover:bg-[#FAF7F2] dark:hover:bg-[#2C1C14] transition-colors align-middle"
                    >
                      <td className="px-3.5 py-3 font-mono font-semibold text-[#4A2C1D] dark:text-[#D6C5AA] whitespace-nowrap">
                        {rep.referenceNumber}
                      </td>
                      <td className="px-3.5 py-3 whitespace-nowrap">
                        <p className="font-semibold text-[#2B1910] dark:text-[#FFFFFF]">
                          {catMeta ? catMeta.name[language] : rep.category}
                        </p>
                        <p className="text-[11px] text-[#6E5242] dark:text-[#C0B099]">
                          {rep.departmentId === 'unassigned'
                            ? isAr
                              ? 'غير موجه بعد'
                              : 'Unassigned'
                            : deptMeta
                              ? deptMeta.department[language]
                              : rep.departmentId}
                        </p>
                      </td>
                      <td className="px-3.5 py-3 max-w-[300px]">
                        <p className="font-semibold text-[#2B1910] dark:text-[#FFFFFF] truncate">
                          {rep.title}
                        </p>
                        <p className="text-[11px] text-[#6E5242] dark:text-[#D9CBB5] truncate">
                          {getDistrictName(rep.districtId || rep.centerId, language)}
                          {rep.villageId
                            ? ` / ${getVillageName(rep.districtId || rep.centerId, rep.villageId, language)}`
                            : ''}{' '}
                          · {rep.locationText}
                        </p>
                      </td>
                      <td className="px-3.5 py-3 text-[#4F3629] dark:text-[#EDE5D6] whitespace-nowrap">
                        {rep.ownerName || '—'}
                      </td>
                      <td className="px-3.5 py-3 whitespace-nowrap">
                        <StatusBadge
                          status={mapStatusBadge(rep.status)}
                          label={statusLabel(rep.status, isAr)}
                        />
                      </td>
                      <td className="px-3.5 py-3 whitespace-nowrap text-[#6E5242] dark:text-[#C0B099]">
                        <p>{formatAge(rep.createdAt, isAr)}</p>
                        <p className="text-[10px]">{formatDate(rep.createdAt, language)}</p>
                      </td>
                      <td className="px-3.5 py-3 whitespace-nowrap text-end">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => openReportModal(rep, 'chat')}
                          >
                            <MessageSquare className="h-3.5 w-3.5 text-[#4A2C1D] dark:text-[#D6C5AA]" aria-hidden="true" />
                            <span>{isAr ? 'محادثة' : 'Chat'}</span>
                          </Button>
                          {rep.status !== 'resolved' && rep.status !== 'rejected' && (
                            <Button
                              variant="accent"
                              size="sm"
                              disabled={busy}
                              onClick={() => void handleQuickMarkSolved(rep)}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>{busy ? '...' : isAr ? 'تم الحل' : 'Solved'}</span>
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => openReportModal(rep, 'details')}
                          >
                            {isAr ? 'إدارة' : 'Manage'}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </ScrollReveal>
        </>
      )}

      {/* Report Inspector & Live Chat Room Modal */}
      <Modal
        open={Boolean(selectedReport)}
        onClose={() => !savingId && setSelectedReport(null)}
        title={selectedReport ? `${selectedReport.referenceNumber} — ${selectedReport.title}` : ''}
        description={
          selectedReport
            ? `${selectedReport.ownerName} · ${getDistrictName(selectedReport.districtId || selectedReport.centerId, language)} · ${selectedReport.locationText}`
            : ''
        }
        maxWidth="lg"
        footer={
          selectedReport && modalTab === 'details' ? (
            <div className="flex flex-wrap items-center justify-between gap-2 w-full">
              {selectedReport.status !== 'resolved' ? (
                <Button
                  variant="accent"
                  size="sm"
                  disabled={Boolean(savingId)}
                  onClick={() => void handleQuickMarkSolved(selectedReport)}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isAr ? 'تعليم كمُحَل فوراً' : 'Mark as Solved'}</span>
                </Button>
              ) : (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#156B3E] dark:text-[#6AD199]">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  <span>{isAr ? 'تم حل هذا البلاغ' : 'Already resolved'}</span>
                </span>
              )}
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setSelectedReport(null)}
                  disabled={Boolean(savingId)}
                >
                  {isAr ? 'إغلاق' : 'Close'}
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={Boolean(savingId)}
                  onClick={() => void handleSaveModalChanges()}
                >
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{savingId ? (isAr ? 'جارٍ الحفظ...' : 'Saving...') : isAr ? 'حفظ التغييرات' : 'Save Update'}</span>
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex justify-end w-full">
              <Button variant="ghost" size="sm" onClick={() => setSelectedReport(null)}>
                {isAr ? 'إغلاق' : 'Close'}
              </Button>
            </div>
          )
        }
      >
        {selectedReport && (
          <div className="space-y-4">
            {/* Modal Tabs: Details vs Live Chat Room */}
            <div className="flex items-center gap-1 rounded-md bg-[#F5F0E6] dark:bg-[#1A100B] p-1 border border-[#E0D5C1] dark:border-[#3F2A1E]">
              <button
                type="button"
                onClick={() => setModalTab('details')}
                className={cn(
                  'flex-1 rounded px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
                  modalTab === 'details'
                    ? 'bg-[#4A2C1D] text-[#FFFFFF] shadow-sm dark:bg-[#D6C5AA] dark:text-[#2B1910]'
                    : 'text-[#4F3629] dark:text-[#D9CBB5]'
                )}
              >
                {isAr ? 'التفاصيل والتوجيه والحالة' : 'Details, Category & Status'}
              </button>
              <button
                type="button"
                onClick={() => setModalTab('chat')}
                className={cn(
                  'flex-1 inline-flex items-center justify-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
                  modalTab === 'chat'
                    ? 'bg-[#4A2C1D] text-[#FFFFFF] shadow-sm dark:bg-[#D6C5AA] dark:text-[#2B1910]'
                    : 'text-[#4F3629] dark:text-[#D9CBB5]'
                )}
              >
                <MessageSquare
                  className={cn(
                    'h-3.5 w-3.5',
                    modalTab === 'chat' ? 'text-[#D6C5AA] dark:text-[#2B1910]' : 'text-[#4A2C1D] dark:text-[#D6C5AA]'
                  )}
                  aria-hidden="true"
                />
                <span>{isAr ? 'غرفة المحادثة مع المواطن' : 'Chat Room with Citizen'}</span>
              </button>
            </div>

            {modalTab === 'chat' ? (
              <PrivateReportChat
                language={language}
                reportId={selectedReport.id}
                reportReference={selectedReport.referenceNumber}
                reportOwnerId={selectedReport.ownerId}
                reportDepartmentId={selectedReport.departmentId}
                currentUid={actor.uid}
                currentName={actor.name}
                currentRole="super_admin"
              />
            ) : (
              <div className="space-y-4">
                <p className="text-sm text-[#2B1910] dark:text-[#F5F0E6] leading-relaxed">
                  {selectedReport.description}
                </p>

                {Array.isArray(selectedReport.photoUrls) && selectedReport.photoUrls.length > 0 && (
                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                    {selectedReport.photoUrls.filter(isSafeFileUrl).map((url, idx) => (
                      <StoredFileLink
                        key={url}
                        url={url}
                        fileName={`citizen-attachment-${idx + 1}.webp`}
                        className="group relative overflow-hidden rounded border border-[#E0D5C1] dark:border-[#3F2A1E] aspect-square"
                      >
                        <StoredImage
                          url={url}
                          alt={`Citizen attachment ${idx + 1}`}
                          className="h-full w-full object-cover"
                        />
                        <span className="absolute end-1 bottom-1 rounded bg-black/50 p-0.5 text-white opacity-0 group-hover:opacity-100 transition-opacity">
                          <ExternalLink className="h-3 w-3" />
                        </span>
                      </StoredFileLink>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Select
                    label={isAr ? 'القطاع / الإدارة المسؤولة' : 'Assigned official department'}
                    value={editDept}
                    onChange={(e) => setEditDept(e.target.value as IssueCategoryId | 'unassigned')}
                    options={[
                      { value: 'unassigned', label: isAr ? 'غير موجه' : 'Unassigned' },
                      ...OFFICIAL_DEPARTMENT_CATEGORIES.map((c) => ({
                        value: c.id,
                        label: `${c.name[language]} — ${c.department[language]}`,
                      })),
                      { value: 'other', label: isAr ? 'أخرى / قيد التصنيف' : 'Other / General' },
                    ]}
                  />
                  <Select
                    label={isAr ? 'الحالة' : 'Status'}
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as ReportStatus)}
                    options={[
                      { value: 'under_review', label: statusLabel('under_review', isAr) },
                      { value: 'assigned', label: statusLabel('assigned', isAr) },
                      { value: 'in_progress', label: statusLabel('in_progress', isAr) },
                      { value: 'resolved', label: statusLabel('resolved', isAr) },
                      { value: 'reopened', label: statusLabel('reopened', isAr) },
                      { value: 'rejected', label: statusLabel('rejected', isAr) },
                    ]}
                  />
                </div>

                {editStatus === 'rejected' && (
                  <Textarea
                    label={isAr ? 'سبب الرفض (إلزامي)' : 'Rejection reason (required)'}
                    value={rejectionReason}
                    onChange={(e) => setRejectionReason(e.target.value)}
                    rows={2}
                    maxLength={500}
                  />
                )}

                <Textarea
                  label={isAr ? 'رد / ملاحظة الحل للمواطن' : 'Reply / resolution note'}
                  value={resolutionNote}
                  onChange={(e) => setResolutionNote(e.target.value)}
                  rows={2}
                  maxLength={1000}
                />

                <Textarea
                  label={isAr ? 'ملاحظة سجل التدقيق (اختياري)' : 'Status history note (optional)'}
                  value={historyNote}
                  onChange={(e) => setHistoryNote(e.target.value)}
                  rows={2}
                  maxLength={600}
                />
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
