import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Camera,
  CheckCircle2,
  Clock,
  FileText,
  Inbox,
  Layers,
  Link2,
  MessageSquare,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  requestIssueSummary,
  type IssueSummaryResult,
} from '../services/aiService';
import { PrivateReportChat } from '../components/PrivateReportChat';
import { PublicIssueUpdates } from '../components/PublicIssueUpdates';
import { ReportsLeafletMap } from '../components/ReportsLeafletMap';
import { StoredFileLink, StoredImage } from '../components/StoredAttachment';
import {
  Button,
  Card,
  EmptyState,
  Modal,
  ScrollReveal,
  Select,
  SkeletonTableRows,
  StatusBadge,
  Textarea,
} from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { useNotifications } from '../hooks/useNotifications';
import { useToast } from '../hooks/useToast';
import type { DepartmentSection } from '../layouts/DepartmentLayout';
import {
  createIssueFromReport,
  linkReportToExistingIssue,
  subscribeDepartmentIssues,
  subscribeDepartmentReports,
  subscribeDepartmentStatusHistory,
  transitionIssueStatus,
  transitionReportStatus,
} from '../services/departmentService';
import { getDistrictName, getVillageName } from '../services/geographicData';
import { OFFICIAL_DEPARTMENT_CATEGORIES, SAMPLE_CATEGORIES } from '../services/previewData';
import { toMillis } from '../services/reportService';
import { validateImageFile } from '../services/storageService';
import type {
  CivicReport,
  IssueCategoryId,
  IssueStatus,
  Language,
  LinkedIssue,
  ReportStatus,
  StatusHistoryEntry,
} from '../types';
import { cn } from '../utilities/cn';
import { isSafeFileUrl } from '../utilities/url';
import { formatNumber } from '../utilities/format';
import { areLocationsProximate, distanceMeters } from '../utilities/geo';
import {
  calculateIssuePriority,
  getPriorityBadgeClasses,
  getPriorityLabel,
} from '../utilities/priority';

interface DepartmentDashboardPageProps {
  language: Language;
  activeSection: DepartmentSection;
  onSelectSection: (section: DepartmentSection) => void;
  initialDepartmentId?: IssueCategoryId;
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
  return new Date(ms).toLocaleDateString(language === 'ar' ? 'ar-EG' : 'en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function hoursElapsed(createdAt: unknown): number {
  const ms = toMillis(createdAt);
  if (!ms) return 0;
  return Math.max(0, Math.round((Date.now() - ms) / (1000 * 60 * 60)));
}

export function DepartmentDashboardPage({
  language,
  activeSection,
  onSelectSection,
  initialDepartmentId,
  initialReportId,
  initialReportTab = 'details',
  onClearInitialReportId,
}: DepartmentDashboardPageProps) {
  const isAr = language === 'ar';
  const {
    firebaseUser,
    profile,
    isAdminRecord,
    testAccountMode,
    activeMockOfficialCategory,
    mockOfficialRequest,
  } = useAuth();
  const { showToast } = useToast();
  const { notifyAction, suppressReportEvent } = useNotifications();
  const isSuperAdmin = profile?.role === 'super_admin' || isAdminRecord;
  const isLockedMockOfficial =
    testAccountMode === 'official_applicant' && Boolean(activeMockOfficialCategory);

  // Department scoping: officials are strictly locked to their own assigned department
  const [adminSelectedDept, setAdminSelectedDept] = useState<IssueCategoryId>(
    activeMockOfficialCategory ||
      initialDepartmentId ||
      (testAccountMode === 'official_applicant' ? mockOfficialRequest?.departmentId : undefined) ||
      (profile?.departmentId as IssueCategoryId) ||
      'roads'
  );
  useEffect(() => {
    if (activeMockOfficialCategory && testAccountMode === 'official_applicant') {
      setAdminSelectedDept(activeMockOfficialCategory);
    } else if (initialDepartmentId) {
      setAdminSelectedDept(initialDepartmentId);
    } else if (testAccountMode === 'official_applicant' && mockOfficialRequest?.departmentId) {
      setAdminSelectedDept(mockOfficialRequest.departmentId);
    }
  }, [activeMockOfficialCategory, initialDepartmentId, testAccountMode, mockOfficialRequest?.departmentId]);

  const departmentId: IssueCategoryId = isLockedMockOfficial
    ? (activeMockOfficialCategory as IssueCategoryId)
    : isSuperAdmin
      ? adminSelectedDept
      : ((profile?.departmentId as IssueCategoryId) || 'roads');

  const deptMeta = SAMPLE_CATEGORIES.find((c) => c.id === departmentId);

  // Live strictly department-isolated Firestore data
  const [reports, setReports] = useState<CivicReport[]>([]);
  const [issues, setIssues] = useState<LinkedIssue[]>([]);
  const [history, setHistory] = useState<StatusHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Search & filters
  const [searchTerm, setSearchTerm] = useState('');
  const [mapFilter, setMapFilter] = useState<'all' | 'open' | 'resolved'>('all');

  // Report Inspector Modal state
  const [selectedReport, setSelectedReport] = useState<CivicReport | null>(null);
  const [reportModalTab, setReportModalTab] = useState<'details' | 'chat'>('details');
  const [nextStatus, setNextStatus] = useState<ReportStatus>('in_progress');
  const [transitionNote, setTransitionNote] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');
  const [resolutionNote, setResolutionNote] = useState('');
  const [impactScore, setImpactScore] = useState(3);
  const [proofFiles, setProofFiles] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);
  const [quickSolvingId, setQuickSolvingId] = useState<string | null>(null);
  const [enlargedPhoto, setEnlargedPhoto] = useState<{ url: string; label: string; fileName: string } | null>(null);
  const proofInputRef = useRef<HTMLInputElement | null>(null);

  // Issue Inspector Modal state
  const [selectedIssue, setSelectedIssue] = useState<LinkedIssue | null>(null);
  const [issueNextStatus, setIssueNextStatus] = useState<ReportStatus>('in_progress');
  const [issueImpact, setIssueImpact] = useState(3);
  const [issueNote, setIssueNote] = useState('');
  const [issueResolution, setIssueResolution] = useState('');
  const [issueRejection, setIssueRejection] = useState('');
  const [issueProofFiles, setIssueProofFiles] = useState<File[]>([]);
  const [issueAiSummary, setIssueAiSummary] = useState<IssueSummaryResult | null>(null);
  const [issueAiBusy, setIssueAiBusy] = useState(false);
  const [issueAiError, setIssueAiError] = useState<string | null>(null);
  const issueProofRef = useRef<HTMLInputElement | null>(null);

  const actor = useMemo(
    () => ({
      uid: firebaseUser?.uid ?? '',
      name: profile?.displayName || firebaseUser?.displayName || 'Department Official',
      role: isSuperAdmin ? ('super_admin' as const) : (profile?.role ?? ('department_officer' as const)),
    }),
    [firebaseUser, profile, isSuperAdmin]
  );

  // Subscribe strictly scoped to `departmentId`
  useEffect(() => {
    if (!firebaseUser || !departmentId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);

    const unsubReports = subscribeDepartmentReports(
      departmentId,
      (items) => {
        setReports(items);
        setLoading(false);
      },
      () => {
        setLoading(false);
        setLoadError(
          isAr
            ? 'تعذر تحميل بلاغات الإدارة. تحقق من صلاحية حسابك الحكومي.'
            : 'Unable to load department reports. Verify your official permissions.'
        );
      }
    );

    const unsubIssues = subscribeDepartmentIssues(
      departmentId,
      setIssues,
      () => undefined
    );

    const unsubHistory = subscribeDepartmentStatusHistory(
      departmentId,
      setHistory,
      () => undefined
    );

    return () => {
      unsubReports();
      unsubIssues();
      unsubHistory();
    };
  }, [firebaseUser, departmentId, isAr]);

  useEffect(() => {
    if (!initialReportId || loading || reports.length === 0) return;
    const match = reports.find((r) => r.id === initialReportId);
    if (match) {
      openReportModal(match, initialReportTab);
      onClearInitialReportId?.();
    }
  }, [initialReportId, initialReportTab, loading, reports, onClearInitialReportId]);

  const openReportModal = (rep: CivicReport, initialTab: 'details' | 'chat' = 'details') => {
    setSelectedReport(rep);
    setReportModalTab(initialTab);
    setNextStatus(rep.status === 'assigned' ? 'in_progress' : rep.status);
    setTransitionNote('');
    setRejectionReason(rep.rejectionReason || '');
    setResolutionNote(rep.resolutionNote || '');
    setImpactScore(rep.impactScore ?? 3);
    setProofFiles([]);
  };

  const handleQuickMarkSolved = async (rep: CivicReport) => {
    if (rep.status === 'resolved') return;
    setQuickSolvingId(rep.id);
    try {
      suppressReportEvent(rep.id);
      await transitionReportStatus({
        report: rep,
        actor,
        nextStatus: 'resolved',
        note: `Marked as solved by ${actor.name}.`,
        resolutionNote:
          rep.resolutionNote ||
          (isAr ? 'تم فحص البلاغ وحله بواسطة مسؤول القطاع.' : 'Issue resolved by the assigned department official.'),
        impactScore: rep.impactScore ?? 3,
      });
      notifyAction({
        type: 'report_resolved',
        variant: 'success',
        titleEn: `Report ${rep.referenceNumber} resolved`,
        titleAr: `تم حل البلاغ ${rep.referenceNumber}`,
        bodyEn: 'Citizen notified.',
        bodyAr: 'تم إشعار المواطن.',
        targetRoute: 'department',
        targetTab: 'resolved',
        targetReportId: rep.id,
      });
      if (selectedReport?.id === rep.id) {
        setSelectedReport({ ...rep, status: 'resolved' });
        setNextStatus('resolved');
      }
    } catch {
      showToast({
        variant: 'error',
        title: isAr ? 'تعذر تحديث حالة البلاغ' : 'Failed to mark report as solved',
      });
    } finally {
      setQuickSolvingId(null);
    }
  };

  const openIssueModal = (iss: LinkedIssue) => {
    setSelectedIssue(iss);
    setIssueNextStatus(iss.status);
    setIssueImpact(iss.impactScore);
    setIssueNote('');
    setIssueResolution(iss.resolutionNote || '');
    setIssueRejection(iss.rejectionReason || '');
    setIssueProofFiles([]);
    setIssueAiSummary(null);
    setIssueAiError(null);
  };

  // Recompute live priority scores so duration stays current even before next write
  const rankedIssues = useMemo(() => {
    return issues
      .map((iss) => {
        const computed = calculateIssuePriority({
          reportCount: iss.report_count,
          category: iss.category,
          createdAtMs: toMillis(iss.createdAt) || Date.now(),
          impactScore: iss.impactScore,
          status: iss.status,
        });
        return {
          ...iss,
          livePriorityScore: computed.score,
          livePriorityLevel: computed.level,
          breakdown: computed.breakdown,
        };
      })
      .sort((a, b) => b.livePriorityScore - a.livePriorityScore);
  }, [issues]);

  // Proximate existing issues for repeated-report linking confirmation
  const linkCandidates = useMemo(() => {
    if (!selectedReport) return [];
    return rankedIssues.filter(
      (iss) =>
        iss.category === selectedReport.category &&
        !iss.reportIds.includes(selectedReport.id) &&
        areLocationsProximate(
          {
            lat: selectedReport.lat ?? selectedReport.latitude,
            lng: selectedReport.lng ?? selectedReport.longitude,
            geohash: selectedReport.geohash,
          },
          { lat: iss.lat, lng: iss.lng, geohash: iss.geohash },
          500
        )
    );
  }, [selectedReport, rankedIssues]);

  // KPI metrics
  const kpis = useMemo(() => {
    const incoming = reports.filter(
      (r) => r.status === 'submitted' || r.status === 'under_review' || r.status === 'assigned'
    ).length;
    const inProgress = reports.filter(
      (r) => r.status === 'in_progress' || r.status === 'reopened'
    ).length;
    const resolved = reports.filter((r) => r.status === 'resolved').length;
    const highPriority = rankedIssues.filter(
      (i) => i.livePriorityLevel === 'high' || i.livePriorityLevel === 'critical'
    ).length;
    const linkedReportsCount = reports.filter((r) => Boolean(r.linkedIssueId)).length;
    return { total: reports.length, incoming, inProgress, resolved, highPriority, linkedReportsCount };
  }, [reports, rankedIssues]);

  // Filtered reports per active section
  const matchesSearch = (rep: CivicReport) => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return true;
    return (
      rep.referenceNumber.toLowerCase().includes(q) ||
      rep.title.toLowerCase().includes(q) ||
      rep.locationText.toLowerCase().includes(q) ||
      (rep.geohash ?? '').toLowerCase().includes(q)
    );
  };

  const incomingReports = useMemo(
    () =>
      reports.filter(
        (r) =>
          (r.status === 'submitted' || r.status === 'under_review' || r.status === 'assigned') &&
          matchesSearch(r)
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [reports, searchTerm]
  );

  const inProgressReports = useMemo(
    () =>
      reports.filter(
        (r) =>
          (r.status === 'in_progress' || r.status === 'reopened') &&
          matchesSearch(r)
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [reports, searchTerm]
  );

  const resolvedReports = useMemo(
    () =>
      reports.filter(
        (r) => (r.status === 'resolved' || r.status === 'rejected') && matchesSearch(r)
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [reports, searchTerm]
  );

  const mapReports = useMemo(() => {
    if (mapFilter === 'open') {
      return reports.filter((r) => r.status !== 'resolved' && r.status !== 'rejected');
    }
    if (mapFilter === 'resolved') {
      return reports.filter((r) => r.status === 'resolved');
    }
    return reports;
  }, [reports, mapFilter]);

  const districtStats = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const r of reports) {
      const key = r.districtId || r.centerId || 'sohag';
      counts[key] = (counts[key] ?? 0) + 1;
    }
    return Object.entries(counts)
      .map(([districtId, count]) => ({ districtId, count }))
      .sort((a, b) => b.count - a.count);
  }, [reports]);

  const avgResolutionHours = useMemo(() => {
    const done = reports.filter((r) => r.status === 'resolved');
    if (done.length === 0) return 0;
    const sum = done.reduce((acc, r) => {
      const start = toMillis(r.createdAt);
      const end = toMillis(r.updatedAt) || start;
      return acc + Math.max(1, (end - start) / (1000 * 60 * 60));
    }, 0);
    return Math.round(sum / done.length);
  }, [reports]);

  const handleAddProofFiles = (
    e: React.ChangeEvent<HTMLInputElement>,
    setter: React.Dispatch<React.SetStateAction<File[]>>
  ) => {
    const files = Array.from(e.target.files ?? []);
    const valid = files.filter((f) => validateImageFile(f) === null);
    if (valid.length < files.length) {
      showToast({
        variant: 'warning',
        title: isAr
          ? 'بعض الصور غير صالحة (JPG/PNG/WebP حتى 300 ميجابايت).'
          : 'Some files skipped (JPG/PNG/WebP up to 300 MB only).',
      });
    }
    setter((prev) => [...prev, ...valid].slice(0, 5));
    e.target.value = '';
  };

  const handleSaveReportTransition = async () => {
    if (!selectedReport) return;
    if (nextStatus === 'rejected' && rejectionReason.trim().length < 5) {
      showToast({
        variant: 'warning',
        title: isAr ? 'يرجى كتابة سبب الرفض.' : 'Please provide a rejection reason (min 5 chars).',
      });
      return;
    }
    setSaving(true);
    try {
      suppressReportEvent(selectedReport.id);
      await transitionReportStatus({
        report: selectedReport,
        actor,
        nextStatus,
        note: transitionNote,
        rejectionReason,
        resolutionNote,
        impactScore,
        proofFiles,
      });
      notifyAction({
        type: nextStatus === 'resolved' ? 'report_resolved' : 'status_change',
        variant: 'success',
        titleEn: `Report ${selectedReport.referenceNumber} → ${statusLabel(nextStatus, false)}`,
        titleAr: `البلاغ ${selectedReport.referenceNumber} ← ${statusLabel(nextStatus, true)}`,
        bodyEn: 'Citizen notified & status history recorded.',
        bodyAr: 'تم إشعار المواطن وتحديث سجل البلاغ.',
        targetRoute: 'department',
        targetTab: nextStatus === 'resolved' ? 'resolved' : 'incoming',
        targetReportId: selectedReport.id,
      });
      setSelectedReport(null);
    } catch (err) {
      const raw = err instanceof Error ? err.message : '';
      showToast({
        variant: 'error',
        title:
          raw.toLowerCase().includes('too large') || raw.includes('650 KB')
            ? isAr
              ? 'حجم إحدى الصور كبير جداً بعد الضغط. جرّب صورة أصغر.'
              : raw
            : isAr
              ? 'فشل تحديث حالة البلاغ.'
              : 'Failed to update report status.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleCreateSharedIssue = async () => {
    if (!selectedReport) return;
    setSaving(true);
    try {
      suppressReportEvent(selectedReport.id);
      const issueId = await createIssueFromReport(selectedReport, actor, impactScore);
      notifyAction({
        type: 'department_update',
        variant: 'success',
        titleEn: `Shared issue created for ${selectedReport.referenceNumber}`,
        titleAr: `تم إنشاء قضية مجمعة للبلاغ ${selectedReport.referenceNumber}`,
        bodyEn: 'Citizen notified and report remains linked.',
        bodyAr: 'تم إشعار المواطن وربط البلاغ بالقضية.',
        targetRoute: 'department',
        targetTab: 'priority',
        targetIssueId: issueId,
      });
      setSelectedReport(null);
    } catch {
      showToast({
        variant: 'error',
        title: isAr ? 'تعذر إنشاء القضية.' : 'Failed to create shared issue.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleLinkToIssue = async (issue: LinkedIssue) => {
    if (!selectedReport) return;
    setSaving(true);
    try {
      suppressReportEvent(selectedReport.id);
      await linkReportToExistingIssue(selectedReport, issue, actor);
      notifyAction({
        type: 'department_update',
        variant: 'success',
        titleEn: `Linked ${selectedReport.referenceNumber} to ${issue.code}`,
        titleAr: `تم ربط ${selectedReport.referenceNumber} بالقضية ${issue.code}`,
        bodyEn: 'Citizen notified & priority updated.',
        bodyAr: 'تم إشعار المواطن وتحديث الأولوية.',
        targetRoute: 'department',
        targetTab: 'priority',
        targetIssueId: issue.id,
      });
      setSelectedReport(null);
    } catch {
      showToast({
        variant: 'error',
        title: isAr ? 'تعذر ربط البلاغ.' : 'Failed to link report.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveIssueTransition = async () => {
    if (!selectedIssue) return;
    if (issueNextStatus === 'rejected' && issueRejection.trim().length < 5) {
      showToast({
        variant: 'warning',
        title: isAr ? 'يرجى كتابة سبب الرفض.' : 'Please enter a rejection reason.',
      });
      return;
    }
    setSaving(true);
    try {
      const linkedOwners = reports
        .filter((r) => selectedIssue.reportIds.includes(r.id))
        .map((r) => r.ownerId);
      await transitionIssueStatus({
        issue: selectedIssue,
        actor,
        nextStatus: issueNextStatus,
        impactScore: issueImpact,
        note: issueNote,
        resolutionNote: issueResolution,
        rejectionReason: issueRejection,
        proofFiles: issueProofFiles,
        linkedReporterUids: linkedOwners,
      });
      notifyAction({
        type: issueNextStatus === 'resolved' ? 'report_resolved' : 'status_change',
        variant: 'success',
        titleEn: `Issue ${selectedIssue.code} → ${statusLabel(issueNextStatus, false)}`,
        titleAr: `القضية ${selectedIssue.code} ← ${statusLabel(issueNextStatus, true)}`,
        bodyEn: 'Linked reporters notified & priority recalculated.',
        bodyAr: 'تم إشعار المبلغين المرتبطين وإعادة حساب الأولوية.',
        targetRoute: 'department',
        targetTab: 'priority',
        targetIssueId: selectedIssue.id,
      });
      setSelectedIssue(null);
    } catch (err) {
      const raw = err instanceof Error ? err.message : '';
      showToast({
        variant: 'error',
        title:
          raw.toLowerCase().includes('too large') || raw.includes('650 KB')
            ? isAr
              ? 'حجم إحدى الصور كبير جداً بعد الضغط. جرّب صورة أصغر.'
              : raw
            : isAr
              ? 'فشل تحديث القضية.'
              : 'Failed to update issue.',
      });
    } finally {
      setSaving(false);
    }
  };

  const renderReportCard = (rep: CivicReport, idx = 0) => {
    const safePhotos = Array.isArray(rep.photoUrls) ? rep.photoUrls.filter(isSafeFileUrl) : [];
    const firstPhoto = safePhotos[0];
    return (
      <ScrollReveal key={rep.id} variant="scale" delayMs={Math.min(idx, 5) * 40}>
        <Card
          padding="md"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:border-[#4A2C1D] dark:hover:border-[#D6C5AA] transition-colors"
        >
          <div className="flex items-start gap-3 min-w-0 flex-1">
            {firstPhoto && (
              <button
                type="button"
                onClick={() => openReportModal(rep, 'details')}
                aria-label={isAr ? 'عرض صور البلاغ' : 'View report photos'}
                className="relative h-14 w-14 shrink-0 overflow-hidden rounded-md border border-[#D3C4AC] dark:border-[#4D3426] bg-[#FAF7F2] dark:bg-[#1A100B] cursor-pointer hover:border-[#4A2C1D] dark:hover:border-[#D6C5AA]"
              >
                <StoredImage
                  url={firstPhoto}
                  alt={rep.title}
                  compactFallback
                  className="h-full w-full object-cover"
                />
                {safePhotos.length > 1 && (
                  <span className="absolute bottom-0.5 end-0.5 rounded bg-[#2B1910]/80 px-1 py-0.5 text-[10px] font-semibold text-white leading-none tabular-nums">
                    +{safePhotos.length - 1}
                  </span>
                )}
              </button>
            )}
            <div className="space-y-1 min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-semibold text-[#4A2C1D] dark:text-[#D6C5AA]">
                  {rep.referenceNumber}
                </span>
                <StatusBadge
                  status={mapStatusBadge(rep.status)}
                  label={statusLabel(rep.status, isAr)}
                />
                {safePhotos.length > 0 && (
                  <span className="inline-flex items-center gap-1 rounded border border-[#D6C5AA]/60 dark:border-[#6B482F] bg-[#FAF7F2] dark:bg-[#2C1C14] px-1.5 py-0.5 text-[10px] font-medium text-[#633D21] dark:text-[#D6C5AA]">
                    <Camera className="h-3 w-3" aria-hidden="true" />
                    <span className="tabular-nums">{safePhotos.length}</span>
                  </span>
                )}
                {rep.linkedIssueId && (
                  <span className="inline-flex items-center gap-1 rounded border border-[#D6C5AA]/60 dark:border-[#6B482F] bg-[#FAF7F2] dark:bg-[#2C1C14] px-1.5 py-0.5 text-[10px] font-medium text-[#633D21] dark:text-[#D6C5AA]">
                    <Link2 className="h-3 w-3" />
                    {isAr ? 'مرتبط بقضية' : 'Linked'}
                  </span>
                )}
              </div>
              <h3 className="text-base font-semibold text-[#2B1910] dark:text-[#FFFFFF] truncate">
                {rep.title}
              </h3>
              <p className="text-xs text-[#4F3629] dark:text-[#EDE5D6]">
                {getDistrictName(rep.districtId || rep.centerId, language)}
                {rep.villageId ? ` / ${getVillageName(rep.districtId || rep.centerId, rep.villageId, language)}` : ''} ·{' '}
                {rep.locationText} · {formatDate(rep.createdAt, language)} ·{' '}
                {hoursElapsed(rep.createdAt)}h
                {rep.geohash ? ` · #${rep.geohash}` : ''}
              </p>
            </div>
          </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button variant="outline" size="sm" onClick={() => openReportModal(rep, 'chat')}>
            <MessageSquare className="h-3.5 w-3.5 text-[#4A2C1D] dark:text-[#D6C5AA]" aria-hidden="true" />
            <span>{isAr ? 'محادثة ورد' : 'Chat & Reply'}</span>
          </Button>
          {rep.status !== 'resolved' && rep.status !== 'rejected' && (
            <Button
              variant="accent"
              size="sm"
              disabled={quickSolvingId === rep.id}
              onClick={() => void handleQuickMarkSolved(rep)}
            >
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {quickSolvingId === rep.id
                  ? '...'
                  : isAr
                    ? 'تم الحل'
                    : 'Mark Solved'}
              </span>
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={() => openReportModal(rep, 'details')}>
            {isAr ? 'إدارة' : 'Inspect'}
          </Button>
        </div>
      </Card>
      </ScrollReveal>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header with Admin Department Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-[#7A4E2D] dark:text-[#D6C5AA]">
            {isAr ? 'لوحة تحكم الجهة الحكومية (نطاق معزول)' : 'Department Dashboard (Isolated Scope)'}
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#4A2C1D] dark:text-[#FFFFFF]">
            {deptMeta ? `${deptMeta.name[language]} — ${deptMeta.department[language]}` : departmentId}
          </h1>
        </div>

        {isSuperAdmin && !isLockedMockOfficial && (
          <div className="w-full sm:w-72">
            <Select
              label={isAr ? 'معاينة قطاع (إدارة عليا)' : 'Switch Official Category (Admin)'}
              value={adminSelectedDept}
              onChange={(e) => setAdminSelectedDept(e.target.value as IssueCategoryId)}
              options={OFFICIAL_DEPARTMENT_CATEGORIES.map((c) => ({
                value: c.id,
                label: `${c.name[language]}`,
              }))}
            />
          </div>
        )}
      </div>

      {loadError && (
        <div
          role="alert"
          className="rounded-md border border-[#EABAB5] bg-[#FDEEEC] dark:bg-[#2A1514] px-4 py-3 text-xs text-[#9A251B] dark:text-[#F59C95]"
        >
          {loadError}
        </div>
      )}

      {/* Search bar on list views */}
      {(activeSection === 'incoming' ||
        activeSection === 'in_progress' ||
        activeSection === 'resolved') && (
        <div className="relative max-w-md">
          <Search className="h-4 w-4 text-[#6E5242] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={
              isAr ? 'بحث بالمرجع أو العنوان أو geohash...' : 'Search reference, title, or geohash...'
            }
            className="h-10 w-full rounded-md border border-[#D3C4AC] dark:border-[#4D3426] bg-[#FFFFFF] dark:bg-[#1A100B] ps-9 pe-3 text-sm text-[#2B1910] dark:text-[#FFFFFF] focus:outline-none focus:ring-2 focus:ring-[#D6C5AA]/50"
          />
        </div>
      )}

      <div key={activeSection} className="animate-section-enter">
        {loading ? (
          <SkeletonTableRows rows={4} />
        ) : activeSection === 'overview' ? (
          /* ---------------- OVERVIEW ---------------- */
          <div className="space-y-6">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {[
              { label: isAr ? 'الإجمالي' : 'Total Reports', value: kpis.total },
              { label: isAr ? 'واردة' : 'Incoming', value: kpis.incoming },
              { label: isAr ? 'أولوية عالية/حرجة' : 'High/Critical Issues', value: kpis.highPriority },
              { label: isAr ? 'جارٍ التنفيذ' : 'In Progress', value: kpis.inProgress },
              { label: isAr ? 'تم الحل' : 'Resolved', value: kpis.resolved },
            ].map((item, idx) => (
              <ScrollReveal key={item.label} variant="scale" delayMs={idx * 45}>
                <Card padding="md" className="h-full">
                  <p className="text-xs text-[#4F3629] dark:text-[#D9CBB5]">{item.label}</p>
                  <p className="mt-1.5 text-3xl font-bold tabular-nums text-[#4A2C1D] dark:text-[#D6C5AA]">
                    {formatNumber(item.value, language)}
                  </p>
                </Card>
              </ScrollReveal>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <ScrollReveal variant="scale" delayMs={50}>
            <Card padding="md" className="space-y-3 h-full">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#4A2C1D] dark:text-[#FFFFFF]">
                  {isAr ? 'أهم القضايا المتكررة' : 'Top Priority Linked Issues'}
                </h2>
                <button
                  type="button"
                  onClick={() => onSelectSection('priority')}
                  className="text-xs font-medium text-[#4A2C1D] dark:text-[#D6C5AA] hover:underline cursor-pointer"
                >
                  {isAr ? 'عرض الكل' : 'View all'}
                </button>
              </div>
              {rankedIssues.length === 0 ? (
                <p className="text-xs text-[#6E5242] dark:text-[#D9CBB5]">
                  {isAr
                    ? 'لم يتم ربط بلاغات متكررة بقضايا مشتركة بعد.'
                    : 'No repeated reports have been linked into shared issues yet.'}
                </p>
              ) : (
                <div className="space-y-2">
                  {rankedIssues.slice(0, 4).map((iss) => (
                    <button
                      key={iss.id}
                      type="button"
                      onClick={() => openIssueModal(iss)}
                      className="w-full text-start rounded-md border border-[#D3C4AC] dark:border-[#4D3426] bg-[#FFFFFF] dark:bg-[#1A100B] p-3 hover:border-[#4A2C1D] dark:hover:border-[#D6C5AA] cursor-pointer flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#2B1910] dark:text-[#FFFFFF] truncate">
                          {iss.code} — {iss.title}
                        </p>
                        <p className="text-[11px] text-[#6E5242] dark:text-[#D9CBB5]">
                          {iss.report_count} {isAr ? 'بلاغات' : 'reports'} · {getDistrictName(iss.districtId, language)}
                        </p>
                      </div>
                      <span
                        className={cn(
                          'rounded border px-2 py-0.5 text-[11px] font-semibold tabular-nums shrink-0',
                          getPriorityBadgeClasses(iss.livePriorityLevel)
                        )}
                      >
                        {iss.livePriorityScore}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </Card>
            </ScrollReveal>

            <ScrollReveal variant="scale" delayMs={110}>
            <Card padding="md" className="space-y-3 h-full">
              <h2 className="text-sm font-semibold text-[#4A2C1D] dark:text-[#FFFFFF]">
                {isAr ? 'أحدث تغييرات الحالة والتوجيه' : 'Recent Status History'}
              </h2>
              {history.length === 0 ? (
                <p className="text-xs text-[#6E5242] dark:text-[#D9CBB5]">
                  {isAr ? 'لا توجد تحديثات مسجلة بعد.' : 'No status transitions logged yet.'}
                </p>
              ) : (
                <div className="divide-y divide-[#E0D5C1] dark:divide-[#3F2A1E]">
                  {history.slice(0, 5).map((h) => (
                    <div key={h.id} className="py-2 text-xs space-y-0.5">
                      <p className="font-semibold text-[#2B1910] dark:text-[#FFFFFF]">
                        {h.fromStatus} → {statusLabel(h.toStatus, isAr)}
                      </p>
                      <p className="text-[#4F3629] dark:text-[#EDE5D6] line-clamp-1">{h.note}</p>
                      <p className="text-[10px] text-[#6E5242] dark:text-[#D9CBB5]">
                        {h.actorName} · {formatDate(h.createdAt, language)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </Card>
            </ScrollReveal>
          </div>
        </div>
      ) : activeSection === 'incoming' ? (
        /* ---------------- INCOMING REPORTS ---------------- */
        incomingReports.length === 0 ? (
          <EmptyState
            icon={Inbox}
            title={isAr ? 'لا توجد بلاغات واردة حالياً' : 'No incoming reports'}
            description={
              isAr
                ? 'ستظهر البلاغات الموجهة لهذه الإدارة تلقائياً هنا.'
                : 'Reports routed to this department will appear here automatically.'
            }
          />
        ) : (
          <div className="space-y-3">{incomingReports.map(renderReportCard)}</div>
        )
      ) : activeSection === 'priority' ? (
        /* ---------------- PRIORITY ISSUES ---------------- */
        rankedIssues.length === 0 ? (
          <EmptyState
            icon={AlertTriangle}
            title={isAr ? 'لا توجد قضايا مجمعة بعد' : 'No shared linked issues yet'}
            description={
              isAr
                ? 'افتح أي بلاغ وارد لإنشاء قضية أو ربط البلاغات المتكررة بها دون حذف أي بلاغ فردي.'
                : 'Inspect incoming reports to create shared issues or link repeated nearby reports without hiding individual submissions.'
            }
          />
        ) : (
          <div className="space-y-3">
            {rankedIssues.map((iss, idx) => (
              <ScrollReveal key={iss.id} variant="scale" delayMs={Math.min(idx, 5) * 40}>
                <Card
                  padding="md"
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-[#4A2C1D] dark:text-[#D6C5AA]">
                        {iss.code}
                      </span>
                      <span
                        className={cn(
                          'rounded border px-2 py-0.5 text-[11px] font-semibold',
                          getPriorityBadgeClasses(iss.livePriorityLevel)
                        )}
                      >
                        {getPriorityLabel(iss.livePriorityLevel, isAr)} · {iss.livePriorityScore}/100
                      </span>
                      <StatusBadge
                        status={mapStatusBadge(iss.status)}
                        label={statusLabel(iss.status, isAr)}
                      />
                    </div>
                    <h3 className="text-base font-semibold text-[#2B1910] dark:text-[#FFFFFF]">
                      {iss.title}
                    </h3>
                    <p className="text-xs text-[#4F3629] dark:text-[#EDE5D6]">
                      <Layers className="inline h-3.5 w-3.5 me-1" />
                      {iss.report_count} {isAr ? 'بلاغات مرتبطة' : 'linked reports'} ·{' '}
                      {getDistrictName(iss.districtId, language)} · #{iss.geohash} ·{' '}
                      {isAr ? 'الأثر:' : 'Impact:'} {iss.impactScore}/5
                    </p>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => openIssueModal(iss)}>
                    {isAr ? 'إدارة القضية' : 'Manage Issue'}
                  </Button>
                </Card>
              </ScrollReveal>
            ))}
          </div>
        )
      ) : activeSection === 'map' ? (
        /* ---------------- MAP VIEW ---------------- */
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {(['all', 'open', 'resolved'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setMapFilter(f)}
                className={cn(
                  'rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer border',
                  mapFilter === f
                    ? 'bg-[#4A2C1D] text-[#FFFFFF] border-[#4A2C1D] dark:bg-[#D6C5AA] dark:text-[#2B1910] dark:border-[#D6C5AA]'
                    : 'bg-[#FFFFFF] dark:bg-[#1A100B] text-[#4F3629] dark:text-[#EDE5D6] border-[#D3C4AC] dark:border-[#4D3426]'
                )}
              >
                {f === 'all'
                  ? isAr
                    ? 'الكل'
                    : 'All'
                  : f === 'open'
                    ? isAr
                      ? 'المفتوحة فقط'
                      : 'Open only'
                    : isAr
                      ? 'المحلولة'
                      : 'Resolved'}
              </button>
            ))}
          </div>
          <ScrollReveal variant="tilt">
            <ReportsLeafletMap
              language={language}
              reports={mapReports}
              issues={rankedIssues}
              onSelectReport={openReportModal}
              onSelectIssue={openIssueModal}
              heightClass="h-[320px] sm:h-[420px] lg:h-[480px]"
            />
          </ScrollReveal>
        </div>
      ) : activeSection === 'in_progress' ? (
        /* ---------------- IN PROGRESS ---------------- */
        inProgressReports.length === 0 ? (
          <EmptyState
            icon={Clock}
            title={isAr ? 'لا توجد بلاغات قيد التنفيذ' : 'No reports currently in progress'}
            description={
              isAr
                ? 'حوّل حالة أي بلاغ وارد إلى جارٍ التنفيذ ليظهر هنا.'
                : 'Transition incoming reports to In Progress or Reopened to track them here.'
            }
          />
        ) : (
          <div className="space-y-3">{inProgressReports.map(renderReportCard)}</div>
        )
      ) : activeSection === 'resolved' ? (
        /* ---------------- RESOLVED ISSUES ---------------- */
        resolvedReports.length === 0 ? (
          <EmptyState
            icon={CheckCircle2}
            title={isAr ? 'لا توجد بلاغات محلولة بعد' : 'No resolved or closed reports yet'}
            description={
              isAr
                ? 'البلاغات المغلقة والمصحوبة بصور إثبات الحل ستظهر هنا.'
                : 'Resolved reports with resolution notes and proof photos will appear here.'
            }
          />
        ) : (
          <div className="space-y-3">{resolvedReports.map(renderReportCard)}</div>
        )
      ) : (
        /* ---------------- ANALYTICS ---------------- */
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <ScrollReveal variant="scale" delayMs={0}>
              <Card padding="md" className="h-full">
                <p className="text-xs text-[#6E5242] dark:text-[#D9CBB5]">
                  {isAr ? 'متوسط زمن الحل' : 'Avg Resolution Time'}
                </p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-[#4A2C1D] dark:text-[#FFFFFF]">
                  {avgResolutionHours}h
                </p>
              </Card>
            </ScrollReveal>
            <ScrollReveal variant="scale" delayMs={45}>
              <Card padding="md" className="h-full">
                <p className="text-xs text-[#6E5242] dark:text-[#D9CBB5]">
                  {isAr ? 'نسبة الربط بقضايا متكررة' : 'Linked Repeat Rate'}
                </p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-[#4A2C1D] dark:text-[#FFFFFF]">
                  {kpis.total > 0 ? Math.round((kpis.linkedReportsCount / kpis.total) * 100) : 0}%
                </p>
              </Card>
            </ScrollReveal>
            <ScrollReveal variant="scale" delayMs={90}>
              <Card padding="md" className="h-full">
                <p className="text-xs text-[#6E5242] dark:text-[#D9CBB5]">
                  {isAr ? 'إجمالي القضايا المجمعة' : 'Shared Issues'}
                </p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-[#4A2C1D] dark:text-[#FFFFFF]">
                  {rankedIssues.length}
                </p>
              </Card>
            </ScrollReveal>
            <ScrollReveal variant="scale" delayMs={135}>
              <Card padding="md" className="h-full">
                <p className="text-xs text-[#6E5242] dark:text-[#D9CBB5]">
                  {isAr ? 'نسبة الحل' : 'Resolution Rate'}
                </p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-[#7A4E2D] dark:text-[#D6C5AA]">
                  {kpis.total > 0 ? Math.round((kpis.resolved / kpis.total) * 100) : 0}%
                </p>
              </Card>
            </ScrollReveal>
          </div>

          <ScrollReveal variant="tilt" delayMs={60}>
          <Card padding="lg" className="space-y-4">
            <div className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-[#4A2C1D] dark:text-[#D6C5AA]" />
              <h2 className="text-sm font-semibold text-[#4A2C1D] dark:text-[#FFFFFF]">
                {isAr ? 'توزيع البلاغات حسب المراكز' : 'Reports by Sohag District'}
              </h2>
            </div>
            {districtStats.length === 0 ? (
              <p className="text-xs text-[#6E5242] dark:text-[#D9CBB5]">
                {isAr ? 'لا توجد بيانات كافية للرسم البياني.' : 'No report data yet for analytics.'}
              </p>
            ) : (
              <div className="space-y-2.5">
                {districtStats.map((row) => {
                  const pct = Math.max(6, Math.round((row.count / Math.max(1, kpis.total)) * 100));
                  return (
                    <div key={row.districtId} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-medium text-[#2B1910] dark:text-[#FFFFFF]">
                          {getDistrictName(row.districtId, language)}
                        </span>
                        <span className="tabular-nums text-[#6E5242] dark:text-[#D9CBB5]">
                          {row.count}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-[#E8DFCF] dark:bg-[#2C1C14] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#4A2C1D] dark:bg-[#D6C5AA]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
          </ScrollReveal>
        </div>
        )}
      </div>

      {/* ---------------- REPORT INSPECTOR & LINKING MODAL ---------------- */}
      <Modal
        open={Boolean(selectedReport)}
        onClose={() => !saving && setSelectedReport(null)}
        title={selectedReport ? `${selectedReport.referenceNumber} — ${selectedReport.title}` : ''}
        description={
          selectedReport
            ? `${getDistrictName(selectedReport.districtId || selectedReport.centerId, language)} · ${selectedReport.locationText} · #${selectedReport.geohash || 'sohag'}`
            : ''
        }
        maxWidth="lg"
        footer={
          selectedReport && (
            <div className="flex flex-wrap items-center justify-between gap-2 w-full">
              {selectedReport.status !== 'resolved' ? (
                <Button
                  variant="accent"
                  size="sm"
                  disabled={saving || quickSolvingId === selectedReport.id}
                  onClick={() => void handleQuickMarkSolved(selectedReport)}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isAr ? 'تعليم كمُحَل' : 'Mark as Solved'}</span>
                </Button>
              ) : (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#156B3E] dark:text-[#6AD199]">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  <span>{isAr ? 'تم حل هذا البلاغ' : 'Resolved'}</span>
                </span>
              )}
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="ghost" size="sm" onClick={() => setSelectedReport(null)} disabled={saving}>
                  {isAr ? 'إغلاق' : 'Close'}
                </Button>
                {reportModalTab === 'details' && (
                  <Button variant="primary" size="sm" onClick={() => void handleSaveReportTransition()} disabled={saving}>
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>{saving ? (isAr ? 'جارٍ الحفظ...' : 'Saving...') : isAr ? 'حفظ تحديث الحالة' : 'Save Status Update'}</span>
                  </Button>
                )}
              </div>
            </div>
          )
        }
      >
        {selectedReport && (
          <div className="space-y-4">
            {/* Segmented Tab Switcher: Details vs Live Chat Room */}
            <div className="flex items-center gap-1 rounded-sm bg-[#F5F0E6] dark:bg-[#1A100B] p-1 border border-[#D4C4AC] dark:border-[#3F2A1E]">
              <button
                type="button"
                onClick={() => setReportModalTab('details')}
                className={cn(
                  'flex-1 rounded-sm border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
                  reportModalTab === 'details'
                    ? 'border-[#3A2115] bg-[#FFFFFF] text-[#4A2C1D] dark:border-[#D6C5AA] dark:bg-[#2C1C14] dark:text-[#D6C5AA]'
                    : 'border-transparent text-[#4F3629] dark:text-[#D9CBB5]'
                )}
              >
                {isAr ? 'التفاصيل وتحديث الحالة' : 'Details & Status'}
              </button>
              <button
                type="button"
                onClick={() => setReportModalTab('chat')}
                className={cn(
                  'flex-1 inline-flex items-center justify-center gap-1.5 rounded-sm border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
                  reportModalTab === 'chat'
                    ? 'border-[#3A2115] bg-[#FFFFFF] text-[#4A2C1D] dark:border-[#D6C5AA] dark:bg-[#2C1C14] dark:text-[#D6C5AA]'
                    : 'border-transparent text-[#4F3629] dark:text-[#D9CBB5]'
                )}
              >
                <MessageSquare className="h-3.5 w-3.5 text-[#4A2C1D] dark:text-[#D6C5AA]" aria-hidden="true" />
                <span>{isAr ? 'المحادثة مع المواطن' : 'Citizen Chat'}</span>
              </button>
            </div>

            {reportModalTab === 'chat' ? (
              <PrivateReportChat
                language={language}
                reportId={selectedReport.id}
                reportReference={selectedReport.referenceNumber}
                reportOwnerId={selectedReport.ownerId}
                reportDepartmentId={selectedReport.departmentId}
                currentUid={actor.uid}
                currentName={actor.name}
                currentRole={actor.role}
              />
            ) : (
              <div className="space-y-5">
                <p className="text-sm text-[#2B1910] dark:text-[#EDE5D6] leading-relaxed">
                  {selectedReport.description}
                </p>

            {/* Citizen Photos */}
            {Array.isArray(selectedReport.photoUrls) && selectedReport.photoUrls.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#4A2C1D] dark:text-[#D6C5AA] inline-flex items-center gap-1.5">
                  <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {isAr
                      ? `الصور المرفقة من المواطن (${selectedReport.photoUrls.filter(isSafeFileUrl).length})`
                      : `Attached citizen photos (${selectedReport.photoUrls.filter(isSafeFileUrl).length})`}
                  </span>
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {selectedReport.photoUrls.filter(isSafeFileUrl).map((url, idx) => (
                    <button
                      key={url}
                      type="button"
                      onClick={() =>
                        setEnlargedPhoto({
                          url,
                          label: `${selectedReport.referenceNumber} — ${isAr ? `صورة المواطن ${idx + 1}` : `Citizen photo ${idx + 1}`}`,
                          fileName: `${selectedReport.referenceNumber}-photo-${idx + 1}.webp`,
                        })
                      }
                      className="group relative overflow-hidden rounded-md border border-[#E0D5C1] dark:border-[#3F2A1E] bg-[#FAF7F2] dark:bg-[#1A100B] aspect-square cursor-pointer hover:border-[#4A2C1D] dark:hover:border-[#D6C5AA] transition-colors"
                    >
                      <StoredImage
                        url={url}
                        alt={`Citizen photo ${idx + 1}`}
                        eager
                        className="h-full w-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Existing Resolution Proof Photos */}
            {Array.isArray(selectedReport.proofPhotoUrls) && selectedReport.proofPhotoUrls.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#156B3E] dark:text-[#6AD199]">
                  {isAr
                    ? `صور إثبات التنفيذ (${selectedReport.proofPhotoUrls.filter(isSafeFileUrl).length})`
                    : `Resolution proof photos (${selectedReport.proofPhotoUrls.filter(isSafeFileUrl).length})`}
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {selectedReport.proofPhotoUrls.filter(isSafeFileUrl).map((url, idx) => (
                    <button
                      key={url}
                      type="button"
                      onClick={() =>
                        setEnlargedPhoto({
                          url,
                          label: `${selectedReport.referenceNumber} — ${isAr ? `إثبات الحل ${idx + 1}` : `Proof photo ${idx + 1}`}`,
                          fileName: `${selectedReport.referenceNumber}-proof-${idx + 1}.webp`,
                        })
                      }
                      className="overflow-hidden rounded-md border border-[#156B3E]/40 aspect-square cursor-pointer hover:border-[#156B3E]"
                    >
                      <StoredImage
                        url={url}
                        alt={`Resolution proof ${idx + 1}`}
                        eager
                        className="h-full w-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Repeated-Issue Linking Panel */}
            <div className="rounded-md border border-[#D6C5AA] dark:border-[#6B482F] bg-[#FAF7F2] dark:bg-[#2C1C14] p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#633D21] dark:text-[#E4D7C3] inline-flex items-center gap-1.5">
                  <Link2 className="h-3.5 w-3.5" />
                  {isAr ? 'ربط البلاغات المتكررة بقضية مشتركة' : 'Repeated-Issue Linking'}
                </p>
                {!selectedReport.linkedIssueId && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={saving}
                    onClick={() => void handleCreateSharedIssue()}
                  >
                    {isAr ? 'إنشاء قضية جديدة' : 'Create New Shared Issue'}
                  </Button>
                )}
              </div>

              {selectedReport.linkedIssueId ? (
                <p className="text-xs text-[#4F3629] dark:text-[#EDE5D6]">
                  {isAr
                    ? `هذا البلاغ مرتبط بالفعل بالقضية (${selectedReport.linkedIssueId}). يبقى البلاغ الفردي محفوظاً بالكامل.`
                    : `Linked to issue ${selectedReport.linkedIssueId}. This individual report remains preserved and visible.`}
                </p>
              ) : linkCandidates.length > 0 ? (
                <div className="space-y-2">
                  <p className="text-[11px] text-[#4F3629] dark:text-[#EDE5D6]">
                    {isAr
                      ? 'تم العثور على قضايا قريبة في نفس القطاع (category + geohash proximity):'
                      : 'Proximate matching issues found (same category + geohash proximity):'}
                  </p>
                  {linkCandidates.map((cand) => {
                    const dist =
                      typeof selectedReport.lat === 'number' && typeof selectedReport.lng === 'number'
                        ? distanceMeters(selectedReport.lat, selectedReport.lng, cand.lat, cand.lng)
                        : null;
                    return (
                      <div
                        key={cand.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded bg-[#FFFFFF] dark:bg-[#1A100B] border border-[#D3C4AC] dark:border-[#4D3426] p-2.5 text-xs"
                      >
                        <div>
                          <p className="font-semibold text-[#2B1910] dark:text-[#FFFFFF]">
                            {cand.code} — {cand.title}
                          </p>
                          <p className="text-[11px] text-[#6E5242] dark:text-[#D9CBB5]">
                            {cand.report_count} {isAr ? 'بلاغات' : 'reports'}
                            {dist !== null ? ` · ~${dist}m` : ''} · #{cand.geohash}
                          </p>
                        </div>
                        <Button
                          variant="accent"
                          size="sm"
                          disabled={saving}
                          onClick={() => void handleLinkToIssue(cand)}
                        >
                          {isAr ? 'تأكيد الربط' : 'Confirm Link'}
                        </Button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-[11px] text-[#4F3629] dark:text-[#EDE5D6]">
                  {isAr
                    ? 'لا توجد قضايا قريبة مطابقة حالياً. يمكنك إنشاء قضية مشتركة جديدة من هذا البلاغ.'
                    : 'No nearby matching issues found. You can create a new shared issue from this report.'}
                </p>
              )}
            </div>

            {/* Status Update Form */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Select
                label={isAr ? 'تحديث الحالة' : 'Next status'}
                value={nextStatus}
                onChange={(e) => setNextStatus(e.target.value as ReportStatus)}
                options={[
                  { value: 'under_review', label: statusLabel('under_review', isAr) },
                  { value: 'assigned', label: statusLabel('assigned', isAr) },
                  { value: 'in_progress', label: statusLabel('in_progress', isAr) },
                  { value: 'resolved', label: statusLabel('resolved', isAr) },
                  { value: 'reopened', label: statusLabel('reopened', isAr) },
                  { value: 'rejected', label: statusLabel('rejected', isAr) },
                ]}
              />
              <Select
                label={isAr ? 'أثر المشكلة على المواطنين (1-5)' : 'Citizen impact score (1-5)'}
                value={String(impactScore)}
                onChange={(e) => setImpactScore(Number(e.target.value))}
                options={[1, 2, 3, 4, 5].map((n) => ({
                  value: String(n),
                  label: `${n} / 5`,
                }))}
              />
            </div>

            {nextStatus === 'rejected' && (
              <Textarea
                label={isAr ? 'سبب الرفض (إلزامي)' : 'Rejection reason (required)'}
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                rows={2}
                maxLength={500}
              />
            )}

            <Textarea
              label={isAr ? 'ملاحظة الحل / المعالجة الميدانية' : 'Resolution / field note'}
              value={resolutionNote}
              onChange={(e) => setResolutionNote(e.target.value)}
              rows={2}
              maxLength={1000}
            />

            <Textarea
              label={isAr ? 'رسالة سجل الحالة (تُحفظ بشكل غير قابل للتعديل)' : 'Status history note (immutable)'}
              value={transitionNote}
              onChange={(e) => setTransitionNote(e.target.value)}
              rows={2}
              maxLength={600}
            />

            {/* Proof Photo Upload */}
            <div className="space-y-2">
              <input
                ref={proofInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                onChange={(e) => handleAddProofFiles(e, setProofFiles)}
                className="hidden"
              />
              <Button
                variant="outline"
                size="sm"
                onClick={() => proofInputRef.current?.click()}
              >
                <Camera className="h-3.5 w-3.5 text-[#4A2C1D] dark:text-[#D6C5AA]" />
                <span>{isAr ? 'رفع صور إثبات الحل' : 'Attach resolution proof photos'}</span>
              </Button>
              {proofFiles.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {proofFiles.map((f, idx) => (
                    <span
                      key={`${f.name}-${idx}`}
                      className="inline-flex items-center gap-1.5 rounded border border-[#D3C4AC] dark:border-[#4D3426] px-2.5 py-1 text-xs"
                    >
                      <span className="truncate max-w-[140px]">{f.name}</span>
                      <button
                        type="button"
                        onClick={() => setProofFiles((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-[#B42318] cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            </div>
            )}
          </div>
        )}
      </Modal>

      {/* ---------------- SHARED ISSUE INSPECTOR MODAL ---------------- */}
      <Modal
        open={Boolean(selectedIssue)}
        onClose={() => !saving && setSelectedIssue(null)}
        title={selectedIssue ? `${selectedIssue.code} — ${selectedIssue.title}` : ''}
        description={
          selectedIssue
            ? `${selectedIssue.report_count} ${isAr ? 'بلاغات مرتبطة' : 'linked reports'} · #${selectedIssue.geohash}`
            : ''
        }
        maxWidth="lg"
        footer={
          selectedIssue && (
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setSelectedIssue(null)} disabled={saving}>
                {isAr ? 'إغلاق' : 'Close'}
              </Button>
              <Button variant="accent" size="sm" onClick={() => void handleSaveIssueTransition()} disabled={saving}>
                {saving ? (isAr ? 'جارٍ الحفظ...' : 'Saving...') : isAr ? 'حفظ تحديث القضية' : 'Update Issue'}
              </Button>
            </div>
          )
        }
      >
        {selectedIssue && (
          <div className="space-y-5">
            {/* Priority Breakdown */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              {(() => {
                const res = calculateIssuePriority({
                  reportCount: selectedIssue.report_count,
                  category: selectedIssue.category,
                  createdAtMs: toMillis(selectedIssue.createdAt) || Date.now(),
                  impactScore: issueImpact,
                  status: issueNextStatus,
                });
                return [
                  { label: isAr ? 'عدد البلاغات' : 'Report Volume', val: `${res.breakdown.volumePoints} pts` },
                  { label: isAr ? 'خطورة القطاع' : 'Category Severity', val: `${res.breakdown.severityPoints} pts` },
                  { label: isAr ? 'مدة عدم الحل' : 'Unresolved Age', val: `${res.breakdown.durationPoints} pts` },
                  { label: isAr ? 'الأثر على السكان' : 'Citizen Impact', val: `${res.breakdown.impactPoints} pts` },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="rounded border border-[#E0D5C1] dark:border-[#3F2A1E] bg-[#FFFFFF] dark:bg-[#1A100B] p-2.5"
                  >
                    <p className="text-[10px] text-[#6E5242] dark:text-[#D9CBB5]">{item.label}</p>
                    <p className="font-semibold text-[#4A2C1D] dark:text-[#FFFFFF] mt-0.5 tabular-nums">
                      {item.val}
                    </p>
                  </div>
                ));
              })()}
            </div>

            {/* Linked Individual Reports (never deleted or hidden) */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-[#4A2C1D] dark:text-[#FFFFFF]">
                  {isAr
                    ? `جميع البلاغات الفردية المرتبطة (${selectedIssue.reportIds.length})`
                    : `All Linked Individual Reports (${selectedIssue.reportIds.length})`}
                </h3>
                <button
                  type="button"
                  disabled={issueAiBusy}
                  onClick={async () => {
                    setIssueAiBusy(true);
                    setIssueAiError(null);
                    try {
                      const linkedDocs = reports
                        .filter((r) => selectedIssue.reportIds.includes(r.id))
                        .map((r) => ({ title: r.title, description: r.description }));
                      const res = await requestIssueSummary({
                        issueCode: selectedIssue.code,
                        category: selectedIssue.category,
                        district: getDistrictName(selectedIssue.districtId, 'en'),
                        reportCount: selectedIssue.report_count,
                        reports:
                          linkedDocs.length > 0
                            ? linkedDocs
                            : [{ title: selectedIssue.title, description: selectedIssue.title }],
                      });
                      setIssueAiSummary(res);
                    } catch (err) {
                      setIssueAiError(
                        err instanceof Error
                          ? err.message
                          : isAr
                            ? 'تعذر إنشاء الملخص حالياً.'
                            : 'Failed to generate AI summary.'
                      );
                    } finally {
                      setIssueAiBusy(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-sm border border-[#C2AE8E] dark:border-[#6B482F] bg-[#FAF7F2] dark:bg-[#2C1C14] px-2.5 py-1 text-[11px] font-medium text-[#3A2115] dark:text-[#D6C5AA] hover:border-[#3A2115] dark:hover:border-[#D6C5AA] cursor-pointer disabled:opacity-50"
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>
                    {issueAiBusy
                      ? isAr
                        ? 'جارٍ التلخيص'
                        : 'Summarizing'
                      : isAr
                        ? 'ملخص عربي/إنجليزي'
                        : 'Bilingual Summary'}
                  </span>
                </button>
              </div>

              {issueAiError && (
                <p className="text-[11px] text-[#9A251B] dark:text-[#F59C95]">{issueAiError}</p>
              )}

              {issueAiSummary && (
                <div className="rounded-md border border-[#D6C5AA]/70 dark:border-[#6B482F] bg-[#FAF7F2] dark:bg-[#2C1C14] p-3 text-xs space-y-2">
                  <div>
                    <p className="text-[10px] font-semibold text-[#633D21] dark:text-[#D6C5AA]">
                      English Summary (AI Advisory)
                    </p>
                    <p className="text-[#2B1910] dark:text-[#FFFFFF] leading-relaxed">
                      {issueAiSummary.summaryEn}
                    </p>
                  </div>
                  <div dir="rtl" className="border-t border-[#D6C5AA]/40 dark:border-[#5C3D2A] pt-2">
                    <p className="text-[10px] font-semibold text-[#633D21] dark:text-[#D6C5AA]">
                      ملخص عربي (استشاري)
                    </p>
                    <p className="text-[#2B1910] dark:text-[#FFFFFF] leading-relaxed">
                      {issueAiSummary.summaryAr}
                    </p>
                  </div>
                </div>
              )}

              <div className="max-h-40 overflow-y-auto divide-y divide-[#E0D5C1] dark:divide-[#3F2A1E] rounded-md border border-[#E0D5C1] dark:border-[#3F2A1E]">
                {selectedIssue.reportIds.map((rid) => {
                  const found = reports.find((r) => r.id === rid);
                  return (
                    <div key={rid} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                      <span className="truncate text-[#2B1910] dark:text-[#FFFFFF]">
                        {found ? `${found.referenceNumber} — ${found.title}` : rid}
                      </span>
                      {found && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedIssue(null);
                            openReportModal(found);
                          }}
                          className="text-[#4A2C1D] dark:text-[#D6C5AA] font-medium hover:underline shrink-0 cursor-pointer"
                        >
                          {isAr ? 'فتح' : 'Open'}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Select
                label={isAr ? 'حالة القضية' : 'Issue status'}
                value={issueNextStatus}
                onChange={(e) => setIssueNextStatus(e.target.value as ReportStatus)}
                options={[
                  { value: 'under_review', label: statusLabel('under_review', isAr) },
                  { value: 'assigned', label: statusLabel('assigned', isAr) },
                  { value: 'in_progress', label: statusLabel('in_progress', isAr) },
                  { value: 'resolved', label: statusLabel('resolved', isAr) },
                  { value: 'reopened', label: statusLabel('reopened', isAr) },
                  { value: 'rejected', label: statusLabel('rejected', isAr) },
                ]}
              />
              <Select
                label={isAr ? 'الأثر على المواطنين (1-5)' : 'Citizen impact (1-5)'}
                value={String(issueImpact)}
                onChange={(e) => setIssueImpact(Number(e.target.value))}
                options={[1, 2, 3, 4, 5].map((n) => ({
                  value: String(n),
                  label: `${n} / 5`,
                }))}
              />
            </div>

            {issueNextStatus === 'rejected' && (
              <Textarea
                label={isAr ? 'سبب الرفض' : 'Rejection reason'}
                value={issueRejection}
                onChange={(e) => setIssueRejection(e.target.value)}
                rows={2}
                maxLength={500}
              />
            )}

            <Textarea
              label={isAr ? 'ملاحظة الحل' : 'Resolution note'}
              value={issueResolution}
              onChange={(e) => setIssueResolution(e.target.value)}
              rows={2}
              maxLength={1000}
            />

            <Textarea
              label={isAr ? 'ملاحظة سجل الحالة' : 'Status history note'}
              value={issueNote}
              onChange={(e) => setIssueNote(e.target.value)}
              rows={2}
              maxLength={600}
            />

            <div className="space-y-2">
              <input
                ref={issueProofRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                onChange={(e) => handleAddProofFiles(e, setIssueProofFiles)}
                className="hidden"
              />
              <Button variant="outline" size="sm" onClick={() => issueProofRef.current?.click()}>
                <Camera className="h-3.5 w-3.5 text-[#4A2C1D] dark:text-[#D6C5AA]" />
                <span>{isAr ? 'إرفاق صور إثبات الحل للقضية' : 'Attach issue proof photos'}</span>
              </Button>
              {issueProofFiles.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {issueProofFiles.map((f, idx) => (
                    <span
                      key={`${f.name}-${idx}`}
                      className="inline-flex items-center gap-1.5 rounded border border-[#D3C4AC] dark:border-[#4D3426] px-2.5 py-1 text-xs"
                    >
                      <span className="truncate max-w-[140px]">{f.name}</span>
                      <button
                        type="button"
                        onClick={() => setIssueProofFiles((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-[#B42318] cursor-pointer"
                        aria-label={isAr ? 'إزالة الملف' : 'Remove file'}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {Array.isArray(selectedIssue.proofPhotoUrls) && selectedIssue.proofPhotoUrls.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-[#E0D5C1] dark:border-[#3F2A1E]">
                <p className="text-xs font-semibold text-[#156B3E] dark:text-[#6AD199]">
                  {isAr
                    ? `صور إثبات الحل للقضية (${selectedIssue.proofPhotoUrls.filter(isSafeFileUrl).length})`
                    : `Issue proof photos (${selectedIssue.proofPhotoUrls.filter(isSafeFileUrl).length})`}
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {selectedIssue.proofPhotoUrls.filter(isSafeFileUrl).map((url, idx) => (
                    <button
                      key={url}
                      type="button"
                      onClick={() =>
                        setEnlargedPhoto({
                          url,
                          label: `${selectedIssue.code} — ${isAr ? `إثبات الحل ${idx + 1}` : `Proof photo ${idx + 1}`}`,
                          fileName: `${selectedIssue.code}-proof-${idx + 1}.webp`,
                        })
                      }
                      className="overflow-hidden rounded-md border border-[#156B3E]/40 aspect-square cursor-pointer hover:border-[#156B3E]"
                    >
                      <StoredImage
                        url={url}
                        alt={`Issue proof ${idx + 1}`}
                        eager
                        className="h-full w-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Official Public Issue Progress Updates (zero personal contact info) */}
            <div className="pt-3 border-t border-[#E0D5C1] dark:border-[#3F2A1E]">
              <PublicIssueUpdates
                language={language}
                issueId={selectedIssue.id}
                issueCode={selectedIssue.code}
                departmentId={selectedIssue.departmentId}
                canPost={true}
                authorUid={actor.uid}
                authorRoleLabel={
                  deptMeta?.department[language] || (isAr ? 'مسؤول الإدارة' : 'Department Official')
                }
                defaultStatus={issueNextStatus}
                linkedReporterUids={Array.from(
                  new Set(
                    reports
                      .filter((r) => selectedIssue.reportIds.includes(r.id))
                      .map((r) => r.ownerId)
                      .filter(Boolean)
                  )
                )}
              />
            </div>
          </div>
        )}
      </Modal>

      {/* Enlarged Photo Lightbox */}
      <Modal
        open={Boolean(enlargedPhoto)}
        onClose={() => setEnlargedPhoto(null)}
        title={enlargedPhoto?.label || (isAr ? 'معاينة الصورة' : 'Photo Preview')}
        maxWidth="lg"
        footer={
          enlargedPhoto && (
            <StoredFileLink
              url={enlargedPhoto.url}
              fileName={enlargedPhoto.fileName}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#D3C4AC] dark:border-[#4D3426] bg-[#FFFFFF] dark:bg-[#21150F] px-3 py-1.5 text-xs font-semibold text-[#4A2C1D] dark:text-[#D6C5AA] hover:border-[#4A2C1D]"
            >
              <span>{isAr ? 'فتح / تحميل الصورة' : 'Open / Download Photo'}</span>
            </StoredFileLink>
          )
        }
      >
        {enlargedPhoto && (
          <StoredImage
            url={enlargedPhoto.url}
            alt={enlargedPhoto.label}
            eager
            className="w-full max-h-[70vh] object-contain rounded-md"
          />
        )}
      </Modal>
    </div>
  );
}
