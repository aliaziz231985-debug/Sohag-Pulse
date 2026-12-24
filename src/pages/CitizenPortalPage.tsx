import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Building2,
  Bus,
  Camera,
  CheckCircle2,
  Clock,
  Droplets,
  FilePlus2,
  HelpCircle,
  Inbox,
  Leaf,
  Lightbulb,
  Mail,
  MapPin,
  Route,
  Search,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  requestCategorySuggestion,
  type CategorySuggestionResult,
} from '../services/aiService';
import { PrivateReportChat } from '../components/PrivateReportChat';
import { PublicIssueUpdates } from '../components/PublicIssueUpdates';
import { StoredImage } from '../components/StoredAttachment';
import {
  SohagLocationPicker,
  type SelectedLocationValue,
} from '../components/SohagLocationPicker';
import {
  Button,
  Card,
  EmptyState,
  Input,
  Modal,
  ScrollReveal,
  Select,
  SkeletonFeedList,
  SkeletonTableRows,
  StatusBadge,
  Textarea,
} from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { useNotifications } from '../hooks/useNotifications';
import { useToast } from '../hooks/useToast';
import {
  findDistrict,
  getDistrictName,
  getVillageName,
} from '../services/geographicData';
import { SAMPLE_CATEGORIES, SOHAG_CENTERS } from '../services/previewData';
import {
  createCivicReport,
  getReportEvents,
  getReportStatusHistory,
  markMessageRead,
  markNotificationRead,
  subscribeUserMessages,
  subscribeUserReports,
  toMillis,
} from '../services/reportService';
import {
  MAX_REPORT_PHOTOS,
  validateImageFile,
} from '../services/storageService';
import type {
  AppShellRoute,
  CivicReport,
  IssueCategoryId,
  IssueStatus,
  Language,
  ReportEvent,
  ReportStatus,
  StatusHistoryEntry,
  UserMessage,
} from '../types';
import { encodeGeohash, isWithinSohagBounds } from '../utilities/geo';
import { cn } from '../utilities/cn';
import { formatNumber } from '../utilities/format';
import { isSafeFileUrl } from '../utilities/url';

export type CitizenTab = 'home' | 'report' | 'my-reports' | 'profile';

interface CitizenPortalPageProps {
  language: Language;
  activeTab: CitizenTab;
  onSelectTab: (tab: CitizenTab) => void;
  onNavigate: (route: AppShellRoute) => void;
  initialReportId?: string | null;
  initialReportTab?: 'details' | 'chat';
  onClearInitialReportId?: () => void;
}

const categoryIcons: Record<IssueCategoryId, React.ComponentType<{ className?: string }>> = {
  roads: Route,
  lighting: Lightbulb,
  water: Droplets,
  waste: Trash2,
  facilities: Building2,
  environment: Leaf,
  transport: Bus,
  other: HelpCircle,
};

const TIMELINE_ORDER: ReportStatus[] = [
  'submitted',
  'under_review',
  'assigned',
  'in_progress',
  'resolved',
];

function mapReportBadgeStatus(status: ReportStatus): IssueStatus {
  if (status === 'under_review') return 'review';
  if (status === 'assigned') return 'in_progress';
  if (status === 'reopened') return 'review';
  return status;
}

function getReportStatusLabel(status: ReportStatus, isAr: boolean): string {
  if (isAr) {
    return {
      submitted: 'تم الإرسال',
      under_review: 'قيد المراجعة',
      assigned: 'تم الإسناد للجهة',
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
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

interface PhotoPreviewItem {
  id: string;
  file: File;
  previewUrl: string;
  progress: number;
}

export function CitizenPortalPage({
  language,
  activeTab,
  onSelectTab,
  onNavigate,
  initialReportId,
  initialReportTab = 'details',
  onClearInitialReportId,
}: CitizenPortalPageProps) {
  const isAr = language === 'ar';
  const { firebaseUser, profile, logout } = useAuth();
  const { notifications, notifyAction } = useNotifications();
  const { showToast } = useToast();
  const BackIcon = isAr ? ArrowRight : ArrowLeft;
  const uid = firebaseUser?.uid ?? '';

  // Live Firestore states scoped to current user only
  const [reports, setReports] = useState<CivicReport[]>([]);
  const [reportsLoading, setReportsLoading] = useState(true);
  const [reportsError, setReportsError] = useState<string | null>(null);
  const [messages, setMessages] = useState<UserMessage[]>([]);

  // Detail tracking view
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [reportEvents, setReportEvents] = useState<ReportEvent[]>([]);
  const [statusHistory, setStatusHistory] = useState<StatusHistoryEntry[]>([]);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [enlargedPhoto, setEnlargedPhoto] = useState<string | null>(null);

  // My Reports filters
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | IssueCategoryId>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ReportStatus>('all');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');

  // Report Submission form
  const initialDistrict = findDistrict(profile?.preferredCenterId || 'sohag') ?? findDistrict('sohag')!;
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<IssueCategoryId>('roads');
  const [locationValue, setLocationValue] = useState<SelectedLocationValue>({
    lat: initialDistrict.lat,
    lng: initialDistrict.lng,
    geohash: encodeGeohash(initialDistrict.lat, initialDistrict.lng, 7),
    districtId: initialDistrict.id,
    villageId: initialDistrict.villages[0]?.id ?? '',
    neighborhood: '',
  });
  const [locationText, setLocationText] = useState('');
  const [photos, setPhotos] = useState<PhotoPreviewItem[]>([]);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [formErrors, setFormErrors] = useState<{
    title?: string;
    description?: string;
    locationText?: string;
    location?: string;
  }>({});
  const [submitting, setSubmitting] = useState(false);
  const [suggestingCat, setSuggestingCat] = useState(false);
  const [catSuggestion, setCatSuggestion] = useState<CategorySuggestionResult | null>(null);
  const [catSuggestError, setCatSuggestError] = useState<string | null>(null);
  const [lastSubmitted, setLastSubmitted] = useState<{
    id: string;
    referenceNumber: string;
    routingStatus: 'routed' | 'unmatched';
    departmentId: IssueCategoryId | 'unassigned';
    geohash: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const photosRef = useRef<PhotoPreviewItem[]>(photos);
  photosRef.current = photos;

  // Cleanup preview object URLs on unmount
  useEffect(() => {
    return () => {
      photosRef.current.forEach((p) => URL.revokeObjectURL(p.previewUrl));
    };
  }, []);

  // Live Firestore subscriptions
  useEffect(() => {
    if (!uid) return;
    setReportsLoading(true);
    const unsubReports = subscribeUserReports(
      uid,
      (items) => {
        setReports(items);
        setReportsLoading(false);
        setReportsError(null);
      },
      () => {
        setReportsLoading(false);
        setReportsError(
          isAr
            ? 'تعذر تحميل بلاغاتك حالياً.'
            : 'Unable to load your reports right now.'
        );
      }
    );

    const unsubMsgs = subscribeUserMessages(uid, setMessages);

    return () => {
      unsubReports();
      unsubMsgs();
    };
  }, [uid, isAr]);

  // Deep-link from NotificationCenter directly into a specific report (and chat when relevant)
  useEffect(() => {
    if (!initialReportId || reportsLoading) return;
    const match = reports.find((r) => r.id === initialReportId);
    if (match) {
      setSelectedReportId(match.id);
      if (initialReportTab === 'chat') {
        window.setTimeout(() => {
          document.getElementById('report-private-chat')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 180);
      }
      onClearInitialReportId?.();
    }
  }, [initialReportId, initialReportTab, reports, reportsLoading, onClearInitialReportId]);

  // Load timeline events when inspecting a specific report
  const selectedReport = useMemo(
    () => reports.find((r) => r.id === selectedReportId) ?? null,
    [reports, selectedReportId]
  );

  useEffect(() => {
    if (!selectedReportId || !uid) {
      setReportEvents([]);
      setStatusHistory([]);
      return;
    }
    let active = true;
    setEventsLoading(true);
    Promise.all([
      getReportEvents(selectedReportId).catch(() => []),
      getReportStatusHistory(uid, selectedReportId).catch(() => []),
    ])
      .then(([evs, hist]) => {
        if (active) {
          setReportEvents(evs);
          setStatusHistory(hist);
        }
      })
      .finally(() => {
        if (active) setEventsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedReportId, uid]);

  // Live KPIs strictly for current user
  const kpis = useMemo(() => {
    const total = reports.length;
    const pending = reports.filter(
      (r) => r.status === 'submitted' || r.status === 'under_review'
    ).length;
    const inProgress = reports.filter(
      (r) =>
        r.status === 'assigned' ||
        r.status === 'in_progress' ||
        r.status === 'reopened'
    ).length;
    const resolved = reports.filter((r) => r.status === 'resolved').length;
    return { total, pending, inProgress, resolved };
  }, [reports]);

  // Filtered & sorted reports
  const filteredReports = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = reports.filter((r) => {
      if (categoryFilter !== 'all' && r.category !== categoryFilter) return false;
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.referenceNumber.toLowerCase().includes(q) ||
        r.title.toLowerCase().includes(q) ||
        r.locationText.toLowerCase().includes(q)
      );
    });
    list.sort((a, b) =>
      sortOrder === 'newest'
        ? toMillis(b.createdAt) - toMillis(a.createdAt)
        : toMillis(a.createdAt) - toMillis(b.createdAt)
    );
    return list;
  }, [reports, searchQuery, categoryFilter, statusFilter, sortOrder]);

  const recentReports = useMemo(
    () =>
      [...reports]
        .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt))
        .slice(0, 4),
    [reports]
  );



  const handleAddPhotos = (event: React.ChangeEvent<HTMLInputElement>) => {
    setPhotoError(null);
    const files = Array.from(event.target.files ?? []);
    if (!files.length) return;

    const remaining = MAX_REPORT_PHOTOS - photos.length;
    if (remaining <= 0) {
      setPhotoError(
        isAr ? 'الحد الأقصى 5 صور لكل بلاغ.' : 'Maximum of 5 photos per report.'
      );
      return;
    }

    const accepted: PhotoPreviewItem[] = [];
    for (const file of files.slice(0, remaining)) {
      const err = validateImageFile(file);
      if (err === 'type') {
        setPhotoError(
          isAr
            ? 'يُسمح فقط بصور JPG وPNG وWebP.'
            : 'Only JPG, PNG, and WebP images are allowed.'
        );
        continue;
      }
      if (err === 'size') {
        setPhotoError(
          isAr
            ? 'يجب ألا يتجاوز حجم كل صورة 300 ميجابايت.'
            : 'Each photo must be 300 MB or smaller.'
        );
        continue;
      }
      accepted.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        file,
        previewUrl: URL.createObjectURL(file),
        progress: 0,
      });
    }

    if (accepted.length > 0) {
      setPhotos((prev) => [...prev, ...accepted]);
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleRemovePhoto = (id: string) => {
    setPhotos((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
  };

  const handleSubmitReport = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!uid) return;

    const errs: {
      title?: string;
      description?: string;
      locationText?: string;
      location?: string;
    } = {};
    if (title.trim().length < 5) {
      errs.title = isAr
        ? 'العنوان يجب أن يكون 5 أحرف على الأقل.'
        : 'Title must be at least 5 characters.';
    }
    if (description.trim().length < 15) {
      errs.description = isAr
        ? 'الوصف يجب أن يكون 15 حرفاً على الأقل.'
        : 'Description must be at least 15 characters.';
    }
    if (locationText.trim().length < 3) {
      errs.locationText = isAr
        ? 'يرجى تحديد القرية أو المعلم الأقرب.'
        : 'Please specify the village, street, or nearest landmark.';
    }
    if (!isWithinSohagBounds(locationValue.lat, locationValue.lng)) {
      errs.location = isAr
        ? 'يرجى وضع الدبوس داخل حدود محافظة سوهاج.'
        : 'Please place the pin inside Sohag Governorate bounds.';
    }
    setFormErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setSubmitting(true);
    try {
      const result = await createCivicReport(
        {
          ownerId: uid,
          ownerName: profile?.displayName || firebaseUser?.displayName || 'Citizen',
          title,
          description,
          category,
          districtId: locationValue.districtId,
          villageId: locationValue.villageId || undefined,
          neighborhood: locationValue.neighborhood || undefined,
          locationText,
          lat: locationValue.lat,
          lng: locationValue.lng,
          photos: photos.map((p) => p.file),
        },
        (index, pct) => {
          setPhotos((prev) =>
            prev.map((item, i) => (i === index ? { ...item, progress: pct } : item))
          );
        }
      );

      photos.forEach((p) => URL.revokeObjectURL(p.previewUrl));
      setPhotos([]);
      setTitle('');
      setDescription('');
      setLocationText('');
      setCatSuggestion(null);
      setCatSuggestError(null);
      setLastSubmitted(result);

      notifyAction({
        type: 'report_update',
        variant: 'success',
        titleEn: `Report ${result.referenceNumber} submitted`,
        titleAr: `تم إرسال البلاغ ${result.referenceNumber}`,
        bodyEn:
          result.routingStatus === 'routed'
            ? `Automatically routed to ${result.departmentId}.`
            : 'Queued for Super Admin review.',
        bodyAr:
          result.routingStatus === 'routed'
            ? `تم توجيه البلاغ تلقائياً إلى قطاع ${result.departmentId}.`
            : 'تم إدراج البلاغ للمراجعة من الإدارة العليا.',
        targetRoute: 'citizen',
        targetTab: 'my-reports',
        targetReportId: result.id,
      });
    } catch (err) {
      const raw = err instanceof Error ? err.message : '';
      const msg =
        raw === 'OUT_OF_SOHAG_BOUNDS'
          ? isAr
            ? 'يجب أن يكون موقع البلاغ داخل حدود محافظة سوهاج.'
            : 'The report pin must be placed inside Sohag Governorate bounds.'
          : raw.includes('storage/') ||
              raw.toLowerCase().includes('too large') ||
              raw.toLowerCase().includes('unsupported')
            ? isAr
              ? 'تعذر رفع إحدى الصور المرفقة. جرّب صورة أصغر (JPG أو PNG أو WebP) أو أرسل البلاغ بدون صور.'
              : 'Failed to upload an attached photo. Try a smaller JPG/PNG/WebP image or submit without it.'
            : isAr
              ? 'تعذر إرسال البلاغ. حاول مرة أخرى.'
              : 'Unable to submit report. Please try again.';
      showToast({
        variant: 'error',
        title: msg,
      });
    } finally {
      setSubmitting(false);
    }
  };

  // ---------------------------------------------------------------------------
  // REPORT DETAIL & TIMELINE VIEW
  // ---------------------------------------------------------------------------
  if (selectedReport) {
    const catObj = SAMPLE_CATEGORIES.find((c) => c.id === selectedReport.category);
    const centerObj = SOHAG_CENTERS.find((c) => c.id === selectedReport.centerId);
    const isRejected = selectedReport.status === 'rejected';
    const reachedIdx = TIMELINE_ORDER.indexOf(selectedReport.status);

    return (
      <div key={`detail-${selectedReport.id}`} className="space-y-6 animate-section-enter">
        <button
          type="button"
          onClick={() => setSelectedReportId(null)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4A2C1D] dark:text-[#D6C5AA] hover:underline cursor-pointer"
        >
          <BackIcon className="h-3.5 w-3.5" />
          <span>{isAr ? 'العودة إلى القائمة' : 'Back to reports'}</span>
        </button>

        <ScrollReveal variant="scale">
          <Card padding="lg" className="space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E0D5C1] dark:border-[#3F2A1E] pb-5">
            <div className="space-y-1.5">
              <p className="font-mono text-xs font-semibold text-[#7A4E2D] dark:text-[#D6C5AA]">
                {selectedReport.referenceNumber}
              </p>
              <h1 className="text-2xl font-bold text-[#4A2C1D] dark:text-[#FFFFFF]">
                {selectedReport.title}
              </h1>
              <p className="text-xs text-[#4F3629] dark:text-[#D9CBB5]">
                {catObj ? catObj.name[language] : selectedReport.category} ·{' '}
                {centerObj ? centerObj.name[language] : selectedReport.centerId} ·{' '}
                {selectedReport.locationText} · {formatDate(selectedReport.createdAt, language)}
              </p>
            </div>
            <StatusBadge
              status={mapReportBadgeStatus(selectedReport.status)}
              label={getReportStatusLabel(selectedReport.status, isAr)}
            />
          </div>

          <div className="space-y-2">
            <h2 className="text-xs font-semibold text-[#4A2C1D] dark:text-[#D6C5AA]">
              {isAr ? 'وصف المشكلة' : 'Issue description'}
            </h2>
            <p className="text-sm text-[#2B1910] dark:text-[#FFFFFF] leading-relaxed whitespace-pre-wrap">
              {selectedReport.description}
            </p>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#4F3629] dark:text-[#D9CBB5]">
              <span>
                {isAr ? 'المنطقة:' : 'Area:'}{' '}
                {getDistrictName(selectedReport.districtId || selectedReport.centerId, language)}
                {selectedReport.villageId
                  ? ` / ${getVillageName(selectedReport.districtId || selectedReport.centerId, selectedReport.villageId, language)}`
                  : ''}
                {selectedReport.neighborhood ? ` — ${selectedReport.neighborhood}` : ''}
              </span>
              {(typeof selectedReport.lat === 'number' || typeof selectedReport.latitude === 'number') && (
                <span className="font-mono">
                  {(selectedReport.lat ?? selectedReport.latitude)?.toFixed(5)},{' '}
                  {(selectedReport.lng ?? selectedReport.longitude)?.toFixed(5)}
                  {selectedReport.geohash ? ` · #${selectedReport.geohash}` : ''}
                </span>
              )}
              <span>
                {isAr ? 'التوجيه:' : 'Routing:'}{' '}
                {selectedReport.departmentId === 'unassigned'
                  ? isAr
                    ? 'قيد مراجعة الإدارة العليا'
                    : 'Pending Super Admin Review'
                  : selectedReport.departmentId}
              </span>
            </div>
          </div>

          {selectedReport.resolutionNote && (
            <div className="rounded-md border border-[#156B3E]/40 dark:border-[#245A3D] bg-[#E8F5EE] dark:bg-[#11261B] p-4 text-xs text-[#156B3E] dark:text-[#6AD199]">
              <p className="font-semibold">{isAr ? 'ملاحظة المعالجة / الحل:' : 'Resolution note:'}</p>
              <p className="mt-1">{selectedReport.resolutionNote}</p>
            </div>
          )}

          {selectedReport.proofPhotoUrls && selectedReport.proofPhotoUrls.length > 0 && (
            <div className="space-y-2.5">
              <h2 className="text-xs font-semibold text-[#4A2C1D] dark:text-[#D6C5AA]">
                {isAr ? 'صور إثبات التنفيذ' : 'Resolution proof photos'}
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {selectedReport.proofPhotoUrls.filter(isSafeFileUrl).map((url, idx) => (
                  <button
                    key={url}
                    type="button"
                    onClick={() => setEnlargedPhoto(url)}
                    className="overflow-hidden rounded-md border border-[#D6C5AA]/60 aspect-square cursor-pointer"
                  >
                    <StoredImage
                      url={url}
                      alt={`Resolution proof ${idx + 1}`}
                      className="h-full w-full object-cover"
                    />
                  </button>
                ))}
              </div>
            </div>
          )}

          {isRejected && selectedReport.rejectionReason && (
            <div className="flex items-start gap-3 rounded-md border border-[#EABAB5] dark:border-[#5A2420] bg-[#FDEEEC] dark:bg-[#2A1514] p-4 text-xs text-[#9A251B] dark:text-[#F59C95]">
              <XCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">{isAr ? 'سبب الرفض:' : 'Rejection reason:'}</p>
                <p className="mt-0.5">{selectedReport.rejectionReason}</p>
              </div>
            </div>
          )}

          {/* Uploaded Photos */}
          {selectedReport.photoUrls.length > 0 && (
            <div className="space-y-2.5">
              <h2 className="text-xs font-semibold text-[#4A2C1D] dark:text-[#D6C5AA]">
                {isAr ? 'الصور المرفقة' : 'Attached photos'}
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                {selectedReport.photoUrls.filter(isSafeFileUrl).map((url, idx) => (
                  <button
                    key={url}
                    type="button"
                    onClick={() => setEnlargedPhoto(url)}
                    className="overflow-hidden rounded-md border border-[#D3C4AC] dark:border-[#4D3426] aspect-square cursor-pointer hover:border-[#D6C5AA]"
                  >
                    <StoredImage
                      url={url}
                      alt={`${selectedReport.title} photo ${idx + 1}`}
                      className="h-full w-full object-cover"
                    />
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Visual Status Timeline */}
          <div className="space-y-4 pt-2 border-t border-[#E0D5C1] dark:border-[#3F2A1E]">
            <h2 className="text-sm font-semibold text-[#4A2C1D] dark:text-[#FFFFFF]">
              {isAr ? 'المسار الزمني لحالة البلاغ' : 'Report tracking timeline'}
            </h2>

            <ol className="grid grid-cols-1 sm:grid-cols-5 gap-3">
              {TIMELINE_ORDER.map((step, index) => {
                const completed = !isRejected && reachedIdx >= index;
                const current = !isRejected && selectedReport.status === step;
                return (
                  <li
                    key={step}
                    className={cn(
                      'rounded-md border p-3 text-xs space-y-1',
                      completed
                        ? 'border-[#D6C5AA] bg-[#FAF7F2] dark:border-[#D6C5AA] dark:bg-[#2C1C14]'
                        : 'border-[#D3C4AC] dark:border-[#3F2A1E] bg-[#FFFFFF] dark:bg-[#1A100B] opacity-75'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold">0{index + 1}</span>
                      {completed ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#7A4E2D] dark:text-[#D6C5AA]" />
                      ) : (
                        <Clock className="h-3.5 w-3.5 text-[#6E5242]" />
                      )}
                    </div>
                    <p
                      className={cn(
                        'font-semibold',
                        current
                          ? 'text-[#4A2C1D] dark:text-[#D6C5AA]'
                          : 'text-[#2B1910] dark:text-[#FFFFFF]'
                      )}
                    >
                      {getReportStatusLabel(step, isAr)}
                    </p>
                  </li>
                );
              })}
            </ol>

            {eventsLoading ? (
              <SkeletonFeedList rows={2} compact />
            ) : statusHistory.length > 0 ? (
              <div className="divide-y divide-[#E0D5C1] dark:divide-[#3F2A1E] rounded-md border border-[#D3C4AC] dark:border-[#3F2A1E] bg-[#FFFFFF] dark:bg-[#1A100B]">
                {statusHistory.map((h) => (
                  <div key={h.id} className="px-4 py-3 flex flex-wrap justify-between gap-2 text-xs">
                    <div>
                      <span className="font-semibold text-[#4A2C1D] dark:text-[#FFFFFF]">
                        {h.fromStatus} → {getReportStatusLabel(h.toStatus, isAr)}
                      </span>{' '}
                      <span className="text-[#4F3629] dark:text-[#EDE5D6]">— {h.note}</span>
                      {h.reason && (
                        <p className="mt-0.5 text-[#9A251B] dark:text-[#F59C95]">
                          {isAr ? 'السبب:' : 'Reason:'} {h.reason}
                        </p>
                      )}
                    </div>
                    <span className="text-[#6E5242] dark:text-[#D9CBB5] whitespace-nowrap">
                      {formatDate(h.createdAt, language)}
                    </span>
                  </div>
                ))}
              </div>
            ) : reportEvents.length > 0 ? (
              <div className="divide-y divide-[#E0D5C1] dark:divide-[#3F2A1E] rounded-md border border-[#D3C4AC] dark:border-[#3F2A1E] bg-[#FFFFFF] dark:bg-[#1A100B]">
                {reportEvents.map((ev) => (
                  <div key={ev.id} className="px-4 py-3 flex flex-wrap justify-between gap-2 text-xs">
                    <div>
                      <span className="font-semibold text-[#4A2C1D] dark:text-[#FFFFFF]">
                        {getReportStatusLabel(ev.status, isAr)}
                      </span>{' '}
                      <span className="text-[#4F3629] dark:text-[#EDE5D6]">— {ev.note}</span>
                    </div>
                    <span className="text-[#6E5242] dark:text-[#D9CBB5]">
                      {formatDate(ev.createdAt, language)}
                    </span>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        </Card>
        </ScrollReveal>

        {/* Strictly Separated Communication Channels */}
        <ScrollReveal variant="scale" delayMs={60}>
          <div id="report-private-chat" className="space-y-4 scroll-mt-20">
          <PrivateReportChat
            language={language}
            reportId={selectedReport.id}
            reportReference={selectedReport.referenceNumber}
            reportOwnerId={selectedReport.ownerId}
            reportDepartmentId={selectedReport.departmentId}
            currentUid={uid}
            currentName={profile?.displayName || firebaseUser?.displayName || 'Citizen'}
            currentRole={profile?.role ?? 'citizen'}
          />

          {selectedReport.linkedIssueId && (
            <PublicIssueUpdates
              language={language}
              issueId={selectedReport.linkedIssueId}
              issueCode={selectedReport.linkedIssueId}
              departmentId={
                (selectedReport.departmentId === 'unassigned'
                  ? selectedReport.category
                  : selectedReport.departmentId) as IssueCategoryId
              }
              canPost={false}
            />
          )}
          </div>
        </ScrollReveal>

        <Modal
          open={Boolean(enlargedPhoto)}
          onClose={() => setEnlargedPhoto(null)}
          title={selectedReport.referenceNumber}
          maxWidth="lg"
        >
          {enlargedPhoto && (
            <StoredImage
              url={enlargedPhoto}
              alt={selectedReport.title}
              className="w-full max-h-[70vh] object-contain rounded-md"
            />
          )}
        </Modal>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // REPORT SUBMISSION TAB
  // ---------------------------------------------------------------------------
  if (activeTab === 'report') {
    return (
      <div key="tab-report" className="max-w-3xl space-y-6 animate-section-enter">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-[#4A2C1D] dark:text-[#FFFFFF]">
            {isAr ? 'الإبلاغ عن مشكلة جديدة' : 'Report a Problem'}
          </h1>
          <p className="text-sm text-[#4F3629] dark:text-[#EDE5D6]">
            {isAr
              ? 'اختر القطاع بنفسك مباشرة — لا يقوم الذكاء الاصطناعي بتغيير اختيارك أو حذف البلاغات المتكررة.'
              : 'Choose the issue category yourself—your selection is never overridden, and repeated reports are always accepted.'}
          </p>
        </div>

        {lastSubmitted && (
          <Card
            padding="md"
            className="border-[#D6C5AA] bg-[#FAF7F2] dark:border-[#D6C5AA] dark:bg-[#2C1C14] flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="flex items-start gap-3">
              <CheckCircle2 className="h-5 w-5 text-[#156B3E] dark:text-[#6AD199] shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-[#4A2C1D] dark:text-[#FFFFFF]">
                  {isAr ? 'تم تسجيل البلاغ بنجاح!' : 'Report submitted!'}
                </p>
                <p className="text-xs text-[#4F3629] dark:text-[#EDE5D6]">
                  {isAr ? 'الرقم المرجعي:' : 'Reference number:'}{' '}
                  <span className="font-mono font-bold">{lastSubmitted.referenceNumber}</span>{' '}
                  · <span className="font-mono">#{lastSubmitted.geohash}</span>
                </p>
                <p className="text-xs text-[#7A4E2D] dark:text-[#D6C5AA] mt-0.5">
                  {lastSubmitted.routingStatus === 'routed'
                    ? isAr
                      ? `تم التوجيه تلقائياً إلى قطاع: ${lastSubmitted.departmentId}`
                      : `Auto-routed to department: ${lastSubmitted.departmentId}`
                    : isAr
                      ? 'تم وضعه في قائمة مراجعة الإدارة العليا (قيد المراجعة).'
                      : 'No matching rule — placed in Super Admin Review Queue (under_review).'}
                </p>
              </div>
            </div>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                const id = lastSubmitted.id;
                setLastSubmitted(null);
                onSelectTab('my-reports');
                setSelectedReportId(id);
              }}
            >
              {isAr ? 'تتبع البلاغ' : 'Track Report'}
            </Button>
          </Card>
        )}

        <ScrollReveal variant="scale" delayMs={40}>
          <Card padding="lg">
            <form onSubmit={(e) => void handleSubmitReport(e)} className="space-y-6" noValidate>
            <Input
              label={isAr ? 'عنوان البلاغ' : 'Report title'}
              placeholder={
                isAr ? 'مثال: هبوط أسفلت بشارع المحطة الرئيسي' : 'e.g., Asphalt collapse on Station Road'
              }
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={140}
              error={formErrors.title}
            />

            <Textarea
              label={isAr ? 'وصف تفصيلي للمشكلة' : 'Detailed description'}
              placeholder={
                isAr
                  ? 'اشرح المشكلة وتأثيرها على السكان والمارة...'
                  : 'Describe the issue, severity, and how it affects residents...'
              }
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={4}
              maxLength={2000}
              error={formErrors.description}
            />

            {/* Explicit Citizen-Chosen Categories (8 exact items) + Optional AI Advisory Chip */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="block text-xs font-semibold text-[#2B1910] dark:text-[#F5F0E6]">
                  {isAr ? 'اختر قطاع المشكلة' : 'Select issue category'}
                </label>
                <button
                  type="button"
                  disabled={suggestingCat || (title.trim().length < 3 && description.trim().length < 10)}
                  onClick={async () => {
                    setSuggestingCat(true);
                    setCatSuggestError(null);
                    try {
                      const res = await requestCategorySuggestion({ title, description });
                      setCatSuggestion(res);
                    } catch (err) {
                      setCatSuggestError(
                        err instanceof Error
                          ? err.message
                          : isAr
                            ? 'تعذر جلب الاقتراح حالياً.'
                            : 'Could not load AI suggestion right now.'
                      );
                    } finally {
                      setSuggestingCat(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#D6C5AA]/60 dark:border-[#6B482F] bg-[#FAF7F2] dark:bg-[#2C1C14] px-2.5 py-1 text-[11px] font-medium text-[#633D21] dark:text-[#D6C5AA] hover:bg-[#F5F0E6] dark:hover:bg-[#362319] transition-colors disabled:opacity-50 cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>
                    {suggestingCat
                      ? isAr
                        ? 'جارٍ التحليل...'
                        : 'Analyzing...'
                      : isAr
                        ? 'اقتراح فئة (استشاري)'
                        : 'Suggest Category (Advisory)'}
                  </span>
                </button>
              </div>

              {catSuggestError && (
                <p className="text-[11px] text-[#9A251B] dark:text-[#F59C95]">{catSuggestError}</p>
              )}

              {catSuggestion && (
                <div className="rounded-md border border-[#D6C5AA] bg-[#FAF7F2] dark:bg-[#2C1C14] px-3.5 py-3 text-xs space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[#4A2C1D] dark:text-[#D6C5AA]">
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>
                        {isAr ? 'اقتراح استشاري:' : 'Advisory suggestion:'}{' '}
                        {SAMPLE_CATEGORIES.find((c) => c.id === catSuggestion.suggestedCategory)
                          ?.name[language] ?? catSuggestion.suggestedCategory}
                      </span>
                    </span>
                    <span className="text-[10px] text-[#6E5242] dark:text-[#D9CBB5]">
                      {isAr ? 'اختيارك هو المعتمد دائماً' : 'Your choice always applies'}
                    </span>
                  </div>
                  <p className="text-[#2B1910] dark:text-[#FFFFFF] leading-snug">
                    {isAr ? catSuggestion.rationaleAr : catSuggestion.rationaleEn}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="accent"
                      size="sm"
                      onClick={() => {
                        setCategory(catSuggestion.suggestedCategory);
                        setCatSuggestion(null);
                      }}
                    >
                      {isAr ? 'قبول الاقتراح' : 'Accept suggestion'}
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setCatSuggestion(null)}>
                      {isAr ? 'الاحتفاظ باختياري' : 'Keep my choice'}
                    </Button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {SAMPLE_CATEGORIES.map((cat) => {
                  const Icon = categoryIcons[cat.id];
                  const active = category === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCategory(cat.id)}
                      className={cn(
                        'flex items-start gap-3 rounded-md border p-3 text-start transition-colors cursor-pointer',
                        active
                          ? 'border-[#4A2C1D] bg-[#FAF7F2] dark:border-[#D6C5AA] dark:bg-[#2C1C14]'
                          : 'border-[#D3C4AC] dark:border-[#4D3426] bg-[#FFFFFF] dark:bg-[#1A100B] hover:border-[#4A2C1D]'
                      )}
                    >
                      <Icon
                        className={cn(
                          'h-4 w-4 shrink-0 mt-0.5',
                          active ? 'text-[#4A2C1D] dark:text-[#D6C5AA]' : 'text-[#6E5242] dark:text-[#D9CBB5]'
                        )}
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#2B1910] dark:text-[#FFFFFF]">
                          {cat.name[language]}
                        </p>
                        <p className="mt-0.5 text-[11px] text-[#6E5242] dark:text-[#D9CBB5] leading-snug">
                          {cat.description[language]}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Interactive Leaflet + OpenStreetMap Sohag Location Picker */}
            <div className="space-y-3 pt-2 border-t border-[#E0D5C1] dark:border-[#3F2A1E]">
              <h2 className="text-xs font-semibold text-[#4A2C1D] dark:text-[#D6C5AA]">
                {isAr ? 'تحديد الموقع داخل محافظة سوهاج' : 'Location inside Sohag Governorate'}
              </h2>
              <SohagLocationPicker
                language={language}
                value={locationValue}
                onChange={setLocationValue}
                error={formErrors.location}
              />
              <Input
                label={isAr ? 'وصف المعلم الأقرب أو الشارع' : 'Street or nearest landmark'}
                placeholder={isAr ? 'مثال: أمام مدرسة النيل' : 'e.g., Near Nile Primary School'}
                value={locationText}
                onChange={(e) => setLocationText(e.target.value)}
                maxLength={240}
                error={formErrors.locationText}
              />
            </div>

            {/* Multi-Photo Upload (mobile camera/gallery compatible) */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-[#2B1910] dark:text-[#F5F0E6]">
                  {isAr
                    ? `صور المشكلة (${photos.length}/${MAX_REPORT_PHOTOS} — حد أقصى 300 ميجابايت لكل صورة)`
                    : `Photos (${photos.length}/${MAX_REPORT_PHOTOS} — max 300 MB each)`}
                </label>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                onChange={handleAddPhotos}
                className="hidden"
              />

              <button
                type="button"
                disabled={photos.length >= MAX_REPORT_PHOTOS || submitting}
                onClick={() => fileInputRef.current?.click()}
                className="flex w-full items-center justify-center gap-2 rounded-md border border-dashed border-[#C9B89D] dark:border-[#4F3629] bg-[#FFFFFF] dark:bg-[#1A100B] px-4 py-5 text-xs font-medium text-[#2B1910] dark:text-[#EDE5D6] hover:border-[#4A2C1D] dark:hover:border-[#D6C5AA] transition-colors cursor-pointer disabled:opacity-50"
              >
                <Camera className="h-4 w-4 text-[#4A2C1D] dark:text-[#D6C5AA]" />
                <span>
                  {isAr
                    ? 'التقط صورة أو اختر من المعرض'
                    : 'Take a photo or choose from gallery'}
                </span>
              </button>

              {photoError && (
                <p className="text-xs text-[#B42318] dark:text-[#FDA29B]">{photoError}</p>
              )}

              {photos.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                  {photos.map((item) => (
                    <div
                      key={item.id}
                      className="relative overflow-hidden rounded-md border border-[#D3C4AC] dark:border-[#4D3426] bg-[#FFFFFF] dark:bg-[#1A100B]"
                    >
                      <img
                        src={item.previewUrl}
                        alt={item.file.name}
                        className="h-24 w-full object-cover"
                      />
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => handleRemovePhoto(item.id)}
                        aria-label={isAr ? 'حذف الصورة' : 'Remove photo'}
                        className="absolute top-1 end-1 rounded bg-[#2B1910]/80 p-1 text-[#FFFFFF] hover:bg-[#B42318] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                      {submitting && (
                        <div className="absolute inset-x-0 bottom-0 h-1.5 bg-black/30">
                          <div
                            className="h-full bg-[#D6C5AA] transition-all"
                            style={{ width: `${item.progress}%` }}
                          />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-[#E0D5C1] dark:border-[#3F2A1E]">
              <Button
                variant="outline"
                onClick={() => onSelectTab('home')}
                disabled={submitting}
              >
                {isAr ? 'إلغاء' : 'Cancel'}
              </Button>
              <Button type="submit" variant="accent" size="lg" disabled={submitting}>
                {submitting
                  ? isAr
                    ? 'جارٍ الإرسال...'
                    : 'Submitting...'
                  : isAr
                    ? 'إرسال البلاغ'
                    : 'Submit Report'}
              </Button>
            </div>
          </form>
          </Card>
        </ScrollReveal>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // MY REPORTS & TRACKING TAB
  // ---------------------------------------------------------------------------
  if (activeTab === 'my-reports') {
    return (
      <div key="tab-my-reports" className="space-y-6 animate-section-enter">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[#4A2C1D] dark:text-[#FFFFFF]">
              {isAr ? 'بلاغاتي وتتبع الحالة' : 'My Reports & Tracking'}
            </h1>
            <p className="text-sm text-[#4F3629] dark:text-[#EDE5D6]">
              {isAr
                ? 'ابحث بالرقم المرجعي أو العنوان وتابع المسار الزمني لكل بلاغ.'
                : 'Search by reference number or title and inspect each report timeline.'}
            </p>
          </div>
          <Button variant="accent" size="sm" onClick={() => onSelectTab('report')}>
            <FilePlus2 className="h-4 w-4" />
            <span>{isAr ? 'بلاغ جديد' : 'New Report'}</span>
          </Button>
        </div>

        {/* Search & Filters */}
        <ScrollReveal delayMs={35}>
          <Card padding="sm" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
          <div className="sm:col-span-2 lg:col-span-5 relative">
            <Search className="h-4 w-4 text-[#6E5242] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                isAr ? 'بحث بالمرجع SP-2026 أو العنوان...' : 'Search SP-2026 reference or title...'
              }
              className="h-10 w-full rounded-md border border-[#D3C4AC] dark:border-[#4D3426] bg-[#FFFFFF] dark:bg-[#1A100B] ps-9 pe-3 text-sm text-[#2B1910] dark:text-[#FFFFFF] focus:outline-none focus:ring-2 focus:ring-[#D6C5AA]/50"
            />
          </div>
          <div className="lg:col-span-3">
            <Select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'all' | IssueCategoryId)}
              options={[
                { value: 'all', label: isAr ? 'كل القطاعات' : 'All categories' },
                ...SAMPLE_CATEGORIES.map((c) => ({ value: c.id, label: c.name[language] })),
              ]}
            />
          </div>
          <div className="lg:col-span-2">
            <Select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | ReportStatus)}
              options={[
                { value: 'all', label: isAr ? 'كل الحالات' : 'All statuses' },
                { value: 'submitted', label: getReportStatusLabel('submitted', isAr) },
                { value: 'under_review', label: getReportStatusLabel('under_review', isAr) },
                { value: 'assigned', label: getReportStatusLabel('assigned', isAr) },
                { value: 'in_progress', label: getReportStatusLabel('in_progress', isAr) },
                { value: 'resolved', label: getReportStatusLabel('resolved', isAr) },
                { value: 'reopened', label: getReportStatusLabel('reopened', isAr) },
                { value: 'rejected', label: getReportStatusLabel('rejected', isAr) },
              ]}
            />
          </div>
          <div className="lg:col-span-2">
            <Select
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value as 'newest' | 'oldest')}
              options={[
                { value: 'newest', label: isAr ? 'الأحدث أولاً' : 'Newest first' },
                { value: 'oldest', label: isAr ? 'الأقدم أولاً' : 'Oldest first' },
              ]}
            />
          </div>
        </Card>
        </ScrollReveal>

        {reportsLoading ? (
          <SkeletonTableRows rows={4} />
        ) : reportsError ? (
          <div className="rounded-md border border-[#EABAB5] bg-[#FDEEEC] p-4 text-xs text-[#9A251B]">
            {reportsError}
          </div>
        ) : filteredReports.length === 0 ? (
          <EmptyState
            icon={Inbox}
            title={
              reports.length === 0
                ? isAr
                  ? 'لم تقم بتقديم أي بلاغات بعد'
                  : 'You have not submitted any reports yet'
                : isAr
                  ? 'لا توجد نتائج مطابقة للبحث'
                  : 'No reports match your filters'
            }
            description={
              reports.length === 0
                ? isAr
                  ? 'ابدأ بالإبلاغ عن أول مشكلة خدمية في منطقتك لمتابعتها مباشرة.'
                  : 'Submit your first civic issue report to start tracking it here.'
                : isAr
                  ? 'جرّب تغيير كلمات البحث أو إعادة ضبط الفلاتر.'
                  : 'Try clearing your search term or resetting the category/status filters.'
            }
            action={
              reports.length === 0 ? (
                <Button variant="accent" onClick={() => onSelectTab('report')}>
                  {isAr ? 'أبلغ عن مشكلة' : 'Report a Problem'}
                </Button>
              ) : (
                <Button
                  variant="outline"
                  onClick={() => {
                    setSearchQuery('');
                    setCategoryFilter('all');
                    setStatusFilter('all');
                  }}
                >
                  {isAr ? 'إعادة ضبط الفلاتر' : 'Reset filters'}
                </Button>
              )
            }
          />
        ) : (
          <div className="space-y-3">
            {filteredReports.map((rep, idx) => {
              const cat = SAMPLE_CATEGORIES.find((c) => c.id === rep.category);
              const center = SOHAG_CENTERS.find((c) => c.id === rep.centerId);
              return (
                <ScrollReveal key={rep.id} variant="scale" delayMs={Math.min(idx, 5) * 45}>
                  <button
                    type="button"
                    onClick={() => setSelectedReportId(rep.id)}
                    className="w-full text-start rounded-lg border border-[#E0D5C1] dark:border-[#3F2A1E] bg-[#F5F0E6] dark:bg-[#21150F] p-4 sm:p-5 hover:border-[#4A2C1D] dark:hover:border-[#D6C5AA] transition-colors cursor-pointer"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <p className="font-mono text-xs font-semibold text-[#4A2C1D] dark:text-[#D6C5AA]">
                          {rep.referenceNumber}
                        </p>
                        <h3 className="text-base font-semibold text-[#2B1910] dark:text-[#FFFFFF]">
                          {rep.title}
                        </h3>
                        <p className="text-xs text-[#4F3629] dark:text-[#EDE5D6]">
                          {cat ? cat.name[language] : rep.category} ·{' '}
                          {center ? center.name[language] : rep.centerId} · {rep.locationText} ·{' '}
                          {formatDate(rep.createdAt, language)}
                        </p>
                      </div>
                      <StatusBadge
                        status={mapReportBadgeStatus(rep.status)}
                        label={getReportStatusLabel(rep.status, isAr)}
                      />
                    </div>
                  </button>
                </ScrollReveal>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // PROFILE TAB
  // ---------------------------------------------------------------------------
  if (activeTab === 'profile') {
    return (
      <div key="tab-profile" className="max-w-xl space-y-6 animate-section-enter">
        <h1 className="text-2xl font-bold text-[#4A2C1D] dark:text-[#FFFFFF]">
          {isAr ? 'ملفي الشخصي' : 'My Profile'}
        </h1>
        <ScrollReveal variant="scale">
          <Card padding="lg" className="space-y-4">
            <div className="space-y-1">
              <p className="text-xs text-[#6E5242] dark:text-[#D9CBB5]">{isAr ? 'الاسم' : 'Display name'}</p>
              <p className="text-base font-semibold text-[#2B1910] dark:text-[#FFFFFF]">
                {profile?.displayName || firebaseUser?.displayName || '—'}
              </p>
            </div>
            <div className="space-y-1">
              <p className="text-xs text-[#6E5242] dark:text-[#D9CBB5]">{isAr ? 'البريد الإلكتروني' : 'Email'}</p>
              <p className="text-sm text-[#2B1910] dark:text-[#EDE5D6]">
                {firebaseUser?.email || '—'}
              </p>
            </div>
            <div className="space-y-1">
              <p className="text-xs text-[#6E5242] dark:text-[#D9CBB5]">{isAr ? 'الدور الحالي' : 'Role'}</p>
              <p className="text-sm font-medium text-[#4A2C1D] dark:text-[#D6C5AA]">
                {profile?.role ?? 'citizen'} · {profile?.status ?? 'active'}
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5 pt-3 border-t border-[#E0D5C1] dark:border-[#3F2A1E]">
              {profile?.role === 'citizen' && profile.status === 'active' && (
                <Button variant="outline" size="sm" onClick={() => onNavigate('official-request')}>
                  {isAr ? 'طلب حساب جهة حكومية' : 'Request Official Account'}
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                onClick={async () => {
                  await logout();
                  onNavigate('landing');
                }}
              >
                {isAr ? 'تسجيل الخروج' : 'Sign out'}
              </Button>
            </div>
          </Card>
        </ScrollReveal>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // HOME / DASHBOARD TAB
  // ---------------------------------------------------------------------------
  return (
    <div key="tab-home" className="space-y-6 animate-section-enter">
      {/* Welcome Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-[#7A4E2D] dark:text-[#D6C5AA]">
            {isAr ? 'بوابة المواطن' : 'Citizen Portal'}
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#4A2C1D] dark:text-[#FFFFFF]">
            {isAr
              ? `مرحباً، ${profile?.displayName || firebaseUser?.displayName || 'مواطن سوهاج'}`
              : `Welcome, ${profile?.displayName || firebaseUser?.displayName || 'Citizen'}`}
          </h1>
          <p className="text-sm text-[#4F3629] dark:text-[#EDE5D6]">
            {isAr
              ? 'ملخص حي لبلاغاتك وإشعاراتك ورسائلك الخاصة.'
              : 'Live summary of your submitted reports, notifications, and messages.'}
          </p>
        </div>

        <Button variant="accent" size="lg" onClick={() => onSelectTab('report')}>
          <MapPin className="h-4 w-4" />
          <span>{isAr ? 'أبلغ عن مشكلة' : 'Report a Problem'}</span>
        </Button>
      </div>

      {/* Live Firestore KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: isAr ? 'إجمالي البلاغات' : 'Total Reports', value: kpis.total },
          { label: isAr ? 'قيد الانتظار' : 'Pending', value: kpis.pending },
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

      {/* Recent Reports */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-[#4A2C1D] dark:text-[#FFFFFF]">
            {isAr ? 'أحدث البلاغات' : 'Recent reports'}
          </h2>
          {reports.length > 0 && (
            <button
              type="button"
              onClick={() => onSelectTab('my-reports')}
              className="text-xs font-medium text-[#4A2C1D] dark:text-[#D6C5AA] hover:underline cursor-pointer"
            >
              {isAr ? 'عرض الكل' : 'View all'}
            </button>
          )}
        </div>

        {reportsLoading ? (
          <SkeletonTableRows rows={2} />
        ) : recentReports.length === 0 ? (
          <EmptyState
            icon={FilePlus2}
            title={isAr ? 'لا توجد بلاغات بعد' : 'No reports submitted yet'}
            description={
              isAr
                ? 'أبلغ عن مشكلة في مركزك أو قريتك وسيتاح لك تتبع كل مرحلة من هنا.'
                : 'Report an issue in your center or village to track every milestone here.'
            }
            action={
              <Button variant="accent" size="sm" onClick={() => onSelectTab('report')}>
                {isAr ? 'أبلغ عن مشكلة' : 'Report a Problem'}
              </Button>
            }
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {recentReports.map((rep, idx) => (
              <ScrollReveal key={rep.id} variant="scale" delayMs={idx * 50}>
                <button
                  type="button"
                  onClick={() => setSelectedReportId(rep.id)}
                  className="w-full h-full text-start rounded-lg border border-[#E0D5C1] dark:border-[#3F2A1E] bg-[#F5F0E6] dark:bg-[#21150F] p-4 hover:border-[#4A2C1D] dark:hover:border-[#D6C5AA] transition-colors cursor-pointer space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-[#4A2C1D] dark:text-[#D6C5AA]">
                      {rep.referenceNumber}
                    </span>
                    <StatusBadge
                      status={mapReportBadgeStatus(rep.status)}
                      label={getReportStatusLabel(rep.status, isAr)}
                    />
                  </div>
                  <p className="text-sm font-semibold text-[#2B1910] dark:text-[#FFFFFF] line-clamp-1">
                    {rep.title}
                  </p>
                  <p className="text-xs text-[#4F3629] dark:text-[#D9CBB5]">
                    {rep.locationText} · {formatDate(rep.createdAt, language)}
                  </p>
                </button>
              </ScrollReveal>
            ))}
          </div>
        )}
      </div>

      {/* Notifications & Messages Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ScrollReveal variant="scale">
          <Card padding="md" className="space-y-3 h-full">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[#4A2C1D] dark:text-[#FFFFFF] inline-flex items-center gap-2">
              <Bell className="h-4 w-4 text-[#7A4E2D] dark:text-[#D6C5AA]" />
              <span>{isAr ? 'الإشعارات' : 'Notifications'}</span>
            </h2>
            <span className="text-xs text-[#6E5242] dark:text-[#D9CBB5] tabular-nums">
              {notifications.filter((n) => !n.read).length} {isAr ? 'غير مقروء' : 'unread'}
            </span>
          </div>

          {notifications.length === 0 ? (
            <p className="text-xs text-[#6E5242] dark:text-[#D9CBB5] py-6 text-center">
              {isAr ? 'لا توجد إشعارات حالياً.' : 'No notifications yet.'}
            </p>
          ) : (
            <ul className="divide-y divide-[#E0D5C1] dark:divide-[#3F2A1E]">
              {notifications.slice(0, 4).map((n) => (
                <li key={n.id} className="py-2.5 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p
                      className={cn(
                        'text-xs',
                        n.read
                          ? 'text-[#4F3629] dark:text-[#D9CBB5]'
                          : 'font-semibold text-[#2B1910] dark:text-[#FFFFFF]'
                      )}
                    >
                      {isAr ? n.titleAr : n.titleEn}
                    </p>
                    <p className="text-[11px] text-[#6E5242] dark:text-[#C0B099]">
                      {isAr ? n.bodyAr : n.bodyEn}
                    </p>
                  </div>
                  {!n.read && (
                    <button
                      type="button"
                      onClick={() => void markNotificationRead(n.id)}
                      className="text-[11px] font-medium text-[#4A2C1D] dark:text-[#D6C5AA] shrink-0 hover:underline cursor-pointer"
                    >
                      {isAr ? 'تم' : 'Mark read'}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          </Card>
        </ScrollReveal>

        <ScrollReveal variant="scale" delayMs={65}>
          <Card padding="md" className="space-y-3 h-full">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[#4A2C1D] dark:text-[#FFFFFF] inline-flex items-center gap-2">
              <Mail className="h-4 w-4 text-[#7A4E2D] dark:text-[#D6C5AA]" />
              <span>{isAr ? 'الرسائل' : 'Messages'}</span>
            </h2>
            <span className="text-xs text-[#6E5242] dark:text-[#D9CBB5] tabular-nums">
              {messages.filter((m) => !m.read).length} {isAr ? 'غير مقروء' : 'unread'}
            </span>
          </div>

          {messages.length === 0 ? (
            <p className="text-xs text-[#6E5242] dark:text-[#D9CBB5] py-6 text-center">
              {isAr ? 'لا توجد رسائل واردة حالياً.' : 'No messages yet.'}
            </p>
          ) : (
            <ul className="divide-y divide-[#E0D5C1] dark:divide-[#3F2A1E]">
              {messages.slice(0, 4).map((m) => (
                <li key={m.id} className="py-2.5 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p
                      className={cn(
                        'text-xs',
                        m.read
                          ? 'text-[#4F3629] dark:text-[#D9CBB5]'
                          : 'font-semibold text-[#2B1910] dark:text-[#FFFFFF]'
                      )}
                    >
                      {m.subject}
                    </p>
                    <p className="text-[11px] text-[#6E5242] dark:text-[#C0B099] line-clamp-2">
                      {m.senderName}: {m.body}
                    </p>
                  </div>
                  {!m.read && (
                    <button
                      type="button"
                      onClick={() => void markMessageRead(m.id)}
                      className="text-[11px] font-medium text-[#4A2C1D] dark:text-[#D6C5AA] shrink-0 hover:underline cursor-pointer"
                    >
                      {isAr ? 'تم' : 'Mark read'}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          </Card>
        </ScrollReveal>
      </div>
    </div>
  );
}
