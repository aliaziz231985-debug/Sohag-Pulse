import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  ExternalLink,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { Button, Input, Select } from './ui';
import { isSuperAdminEmail } from '../services/authService';
import { SAMPLE_CATEGORIES, SOHAG_CENTERS } from '../services/previewData';
import { toMillis } from '../services/reportService';
import type {
  CivicReport,
  IssueCategoryId,
  Language,
  OfficialRequest,
  UserProfile,
} from '../types';
import { cn } from '../utilities/cn';
import { StoredFileLink } from './StoredAttachment';
import { isSafeFileUrl } from '../utilities/url';

const FIRESTORE_CONSOLE_URL =
  'https://console.firebase.google.com/project/circular-appliance-69brs/firestore/databases/ai-studio-remixsohagpulse-95bcaaeb-e993-4cc9-a682-7a32ec693fb0/data';

interface OwnerDatabaseWorkbookProps {
  language: Language;
  ownerEmail: string;
  users: UserProfile[];
  officialRequests: OfficialRequest[];
  reports: CivicReport[];
  loading: boolean;
  actionBusy: boolean;
  onRefresh: () => Promise<void>;
  onBack: () => void;
  onApproveRequest: (
    request: OfficialRequest,
    assignedDept: IssueCategoryId,
    assignedCenter: string,
    assignedRole: 'department_officer' | 'super_admin',
    note: string
  ) => Promise<void>;
  onRejectRequest: (request: OfficialRequest, reason: string) => Promise<void>;
  onSuspendRequest: (request: OfficialRequest, reason: string) => Promise<void>;
}

interface WorkbookRow {
  uid: string;
  name: string;
  email: string;
  roleKind: 'owner' | 'official' | 'citizen';
  roleLabel: string;
  statusLabel: string;
  statusRaw: string;
  departmentLabel: string;
  centerLabel: string;
  totalReports: number;
  pendingReports: number;
  inProgressReports: number;
  resolvedReports: number;
  langTheme: string;
  lastActiveText: string;
  lastActiveMillis: number;
  profile: UserProfile | null;
  officialRequest: OfficialRequest | null;
}


function formatWorkbookDate(millis: number, language: Language): string {
  if (!millis) return '—';
  return new Date(millis).toLocaleString(language === 'ar' ? 'ar-EG' : 'en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function getDeptLabel(deptId: string | undefined, language: Language): string {
  if (!deptId) return '—';
  const match = SAMPLE_CATEGORIES.find((c) => c.id === deptId);
  return match ? match.department[language] : deptId;
}

function getCenterLabel(centerId: string | undefined, language: Language): string {
  if (!centerId) return '—';
  if (centerId === 'all_governorate') {
    return language === 'ar' ? 'جميع المراكز' : 'All Sohag';
  }
  const match = SOHAG_CENTERS.find((c) => c.id === centerId);
  return match ? match.name[language] : centerId;
}

export function OwnerDatabaseWorkbook({
  language,
  ownerEmail,
  users,
  officialRequests,
  reports,
  loading,
  actionBusy,
  onRefresh,
  onBack,
  onApproveRequest,
  onRejectRequest,
  onSuspendRequest,
}: OwnerDatabaseWorkbookProps) {
  const isAr = language === 'ar';
  const BackIcon = isAr ? ArrowRight : ArrowLeft;

  const [filterText, setFilterText] = useState('');
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [reviewDept, setReviewDept] = useState<IssueCategoryId>('roads');
  const [reviewCenter, setReviewCenter] = useState('sohag');
  const [reviewRole, setReviewRole] = useState<'department_officer' | 'super_admin'>(
    'department_officer'
  );
  const [reviewNote, setReviewNote] = useState('');

  // Merge users + official_requests strictly keyed by unique Firebase Auth UID
  const rows = useMemo<WorkbookRow[]>(() => {
    const requestByUid = new Map<string, OfficialRequest>();
    for (const req of officialRequests) {
      if (req.uid && !requestByUid.has(req.uid)) {
        requestByUid.set(req.uid, req);
      }
    }

    const reportStatsByUid = new Map<
      string,
      { total: number; pending: number; inProgress: number; resolved: number }
    >();
    for (const rep of reports) {
      if (!rep.ownerId) continue;
      const cur = reportStatsByUid.get(rep.ownerId) ?? {
        total: 0,
        pending: 0,
        inProgress: 0,
        resolved: 0,
      };
      cur.total += 1;
      if (rep.status === 'submitted' || rep.status === 'under_review' || rep.status === 'assigned') {
        cur.pending += 1;
      } else if (rep.status === 'in_progress' || rep.status === 'reopened') {
        cur.inProgress += 1;
      } else if (rep.status === 'resolved') {
        cur.resolved += 1;
      }
      reportStatsByUid.set(rep.ownerId, cur);
    }

    const mergedByUid = new Map<string, { profile: UserProfile | null; req: OfficialRequest | null }>();
    for (const u of users) {
      if (!u.uid) continue;
      mergedByUid.set(u.uid, { profile: u, req: requestByUid.get(u.uid) ?? null });
    }
    for (const req of officialRequests) {
      if (!req.uid || mergedByUid.has(req.uid)) continue;
      mergedByUid.set(req.uid, { profile: null, req });
    }

    const list: WorkbookRow[] = [];
    for (const [uid, entry] of mergedByUid.entries()) {
      const p = entry.profile;
      const req = entry.req;
      const email = p?.email || req?.email || '—';
      const name = p?.displayName || req?.fullName || email.split('@')[0] || uid;
      const isOwnerAccount =
        p?.role === 'super_admin' || isSuperAdminEmail(email);
      const isOfficial = !isOwnerAccount && p?.role === 'department_officer';
      const roleKind: WorkbookRow['roleKind'] = isOwnerAccount
        ? 'owner'
        : isOfficial
          ? 'official'
          : 'citizen';

      const roleLabel = isOwnerAccount
        ? isAr
          ? 'Super Admin'
          : 'Owner'
        : isOfficial
          ? isAr
            ? 'مسؤول رسمي'
            : 'Official'
          : isAr
            ? 'مواطن'
            : 'Citizen';

      const statusRaw = req?.status === 'pending' ? 'pending_approval' : p?.status || req?.status || 'active';
      const statusLabel =
        statusRaw === 'active'
          ? isAr
            ? 'نشط'
            : 'active'
          : statusRaw === 'pending_approval'
            ? isAr
              ? 'طلب رسمي معلق'
              : 'pending request'
            : statusRaw === 'suspended'
              ? isAr
                ? 'معلق'
                : 'suspended'
              : statusRaw === 'rejected'
                ? isAr
                  ? 'مرفوض'
                  : 'rejected'
                : statusRaw;

      const stats = reportStatsByUid.get(uid) ?? {
        total: 0,
        pending: 0,
        inProgress: 0,
        resolved: 0,
      };

      const langCode = (p?.preferredLanguage || 'en').toUpperCase();
      const themeCode = p?.preferredTheme || 'light';
      const lastMillis = Math.max(
        toMillis(p?.lastActiveAt),
        toMillis(p?.updatedAt),
        toMillis(req?.updatedAt),
        toMillis(p?.createdAt),
        toMillis(req?.createdAt)
      );

      list.push({
        uid,
        name,
        email,
        roleKind,
        roleLabel,
        statusLabel,
        statusRaw,
        departmentLabel: getDeptLabel(p?.departmentId || req?.assignedDepartmentId || req?.departmentId, language),
        centerLabel: getCenterLabel(
          p?.assignedCenterId || req?.assignedCenterId || p?.preferredCenterId || req?.centerId,
          language
        ),
        totalReports: stats.total,
        pendingReports: stats.pending,
        inProgressReports: stats.inProgress,
        resolvedReports: stats.resolved,
        langTheme: `${langCode} · ${themeCode}`,
        lastActiveText: formatWorkbookDate(lastMillis, language),
        lastActiveMillis: lastMillis,
        profile: p,
        officialRequest: req,
      });
    }

    return list.sort((a, b) => {
      if (a.roleKind === 'owner' && b.roleKind !== 'owner') return -1;
      if (b.roleKind === 'owner' && a.roleKind !== 'owner') return 1;
      if (a.statusRaw === 'pending_approval' && b.statusRaw !== 'pending_approval') return -1;
      if (b.statusRaw === 'pending_approval' && a.statusRaw !== 'pending_approval') return 1;
      return b.lastActiveMillis - a.lastActiveMillis;
    });
  }, [users, officialRequests, reports, language, isAr]);

  const filteredRows = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.email.toLowerCase().includes(q) ||
        r.roleLabel.toLowerCase().includes(q) ||
        r.statusLabel.toLowerCase().includes(q) ||
        r.uid.toLowerCase().includes(q)
    );
  }, [rows, filterText]);

  const activeRow = useMemo(() => {
    if (selectedUid) {
      const match = filteredRows.find((r) => r.uid === selectedUid);
      if (match) return match;
    }
    return filteredRows[0] ?? null;
  }, [filteredRows, selectedUid]);

  useEffect(() => {
    if (activeRow?.officialRequest) {
      setReviewDept(
        activeRow.officialRequest.assignedDepartmentId ||
          activeRow.officialRequest.departmentId
      );
      setReviewCenter(
        activeRow.officialRequest.assignedCenterId ||
          activeRow.officialRequest.centerId
      );
      setReviewRole(activeRow.officialRequest.assignedRole || 'department_officer');
      setReviewNote(activeRow.officialRequest.reviewNote || '');
    } else {
      setReviewNote('');
    }
  }, [activeRow?.uid]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSelectRow = (row: WorkbookRow) => {
    setSelectedUid(row.uid);
  };

  const officialsCount = rows.filter((r) => r.roleKind === 'official').length;
  const pendingReqCount = officialRequests.filter((r) => r.status === 'pending').length;

  const handleExportJson = () => {
    const snapshot = {
      exportedAt: new Date().toISOString(),
      exportedBy: ownerEmail,
      project: 'Sohag Pulse',
      databaseId: 'ai-studio-remixsohagpulse-95bcaaeb-e993-4cc9-a682-7a32ec693fb0',
      summary: {
        totalUsers: rows.length,
        officials: officialsCount,
        pendingRequests: pendingReqCount,
        totalReports: reports.length,
      },
      rows: rows.map((r, index) => ({
        row: index + 1,
        uid: r.uid,
        name: r.name,
        email: r.email,
        role: r.roleKind,
        status: r.statusRaw,
        department: r.departmentLabel,
        center: r.centerLabel,
        reports: r.totalReports,
        pending: r.pendingReports,
        inProgress: r.inProgressReports,
        resolved: r.resolvedReports,
        langTheme: r.langTheme,
        lastActive: r.lastActiveText,
        officialRequest: r.officialRequest
          ? {
              status: r.officialRequest.status,
              jobTitle: r.officialRequest.jobTitle,
              workPhone: r.officialRequest.workPhone,
              departmentId: r.officialRequest.departmentId,
              centerId: r.officialRequest.centerId,
              justification: r.officialRequest.justification,
              reviewNote: r.officialRequest.reviewNote ?? null,
            }
          : null,
      })),
    };

    const blob = new Blob([JSON.stringify(snapshot, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `sohag-pulse-database-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const letterHeaders = [
    { key: 'A', label: isAr ? 'الاسم' : 'Name' },
    { key: 'B', label: isAr ? 'البريد الإلكتروني' : 'Email' },
    { key: 'C', label: isAr ? 'الدور' : 'Role' },
    { key: 'D', label: isAr ? 'الحالة' : 'Status' },
    { key: 'E', label: isAr ? 'الجهة' : 'Department' },
    { key: 'F', label: isAr ? 'المركز' : 'Center' },
    { key: 'G', label: isAr ? 'البلاغات' : 'Reports' },
    { key: 'H', label: isAr ? 'معلقة' : 'Pending' },
    { key: 'I', label: isAr ? 'جارٍ التنفيذ' : 'In Progress' },
    { key: 'J', label: isAr ? 'محلولة' : 'Resolved' },
    { key: 'K', label: isAr ? 'اللغة · المظهر' : 'Lang · Theme' },
    { key: 'L', label: isAr ? 'آخر نشاط' : 'Last Active' },
    { key: 'M', label: 'UID' },
  ];

  return (
    <div className="space-y-5">
      {/* Top Workbook Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#E0D5C1] dark:border-[#3F2A1E] pb-4">
        <div className="space-y-1 min-w-0">
          <p className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium tracking-wider uppercase text-[#6E5242] dark:text-[#D9CBB5]">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#4A2C1D] dark:text-[#D6C5AA]" aria-hidden="true" />
            <span className="truncate">
              {isAr ? 'سجل المالك السري' : 'OWNER-ONLY WORKBOOK'} · {ownerEmail}
            </span>
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-[#4A2C1D] dark:text-[#FFFFFF]">
            {isAr
              ? 'قاعدة بيانات نبض سوهاج — جدول البيانات'
              : 'Sohag Pulse Database — Excel Sheet'}
          </h1>
          <p className="text-xs sm:text-sm text-[#4F3629] dark:text-[#D9CBB5]">
            {isAr
              ? 'مصنف Firebase Firestore حي ومصرح به حصرياً لحسابي الإدارة العليا الموثقين (كل مستخدم له UID فريد).'
              : 'Live Firebase Firestore workbook authorized exclusively for the two verified super admin accounts.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <a
            href={FIRESTORE_CONSOLE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-10 sm:h-9 items-center gap-1.5 rounded-md border border-[#D3C4AC] dark:border-[#4D3426] bg-[#F5F0E6] dark:bg-[#21150F] px-3 text-xs font-medium text-[#2B1910] dark:text-[#FFFFFF] hover:bg-[#EDE5D6] dark:hover:bg-[#2C1C14] transition-colors"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isAr ? 'Firebase Console' : 'Firebase Console'}</span>
          </a>

          <Button
            variant="outline"
            size="sm"
            onClick={() => void onRefresh()}
            disabled={loading}
          >
            <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
            <span>{isAr ? 'تحديث' : 'Refresh'}</span>
          </Button>

          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex h-10 sm:h-9 items-center gap-1.5 rounded-md bg-[#4A2C1D] dark:bg-[#D6C5AA] px-3.5 text-xs font-semibold text-[#FFFFFF] dark:text-[#2B1910] hover:bg-[#3A2115] dark:hover:bg-[#E4D7C3] transition-colors cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isAr ? 'تصدير JSON' : 'Export JSON'}</span>
          </button>

          <Button variant="outline" size="sm" onClick={onBack}>
            <BackIcon className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isAr ? 'رجوع' : 'Back'}</span>
          </Button>
        </div>
      </div>

      {/* 4 KPI Cards + Search Filter */}
      <div className="grid grid-cols-2 lg:grid-cols-12 gap-3 items-stretch">
        <div className="lg:col-span-2 rounded-lg border border-[#E0D5C1] dark:border-[#3F2A1E] bg-[#F5F0E6] dark:bg-[#21150F] px-4 py-3">
          <p className="text-[11px] font-medium text-[#6E5242] dark:text-[#C0B099]">
            {isAr ? 'الصفوف (المستخدمون)' : 'Rows (Users)'}
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#2B1910] dark:text-[#FFFFFF]">
            {rows.length}
          </p>
        </div>

        <div className="lg:col-span-2 rounded-lg border border-[#E0D5C1] dark:border-[#3F2A1E] bg-[#F5F0E6] dark:bg-[#21150F] px-4 py-3">
          <p className="text-[11px] font-medium text-[#6E5242] dark:text-[#C0B099]">
            {isAr ? 'المسؤولون الرسميون' : 'Officials'}
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#2B1910] dark:text-[#FFFFFF]">
            {officialsCount}
          </p>
        </div>

        <div className="lg:col-span-2 rounded-lg border border-[#E0D5C1] dark:border-[#3F2A1E] bg-[#F5F0E6] dark:bg-[#21150F] px-4 py-3">
          <p className="text-[11px] font-medium text-[#6E5242] dark:text-[#C0B099]">
            {isAr ? 'طلبات معلقة' : 'Pending Requests'}
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#2B1910] dark:text-[#FFFFFF]">
            {pendingReqCount}
          </p>
        </div>

        <div className="lg:col-span-2 rounded-lg border border-[#E0D5C1] dark:border-[#3F2A1E] bg-[#F5F0E6] dark:bg-[#21150F] px-4 py-3">
          <p className="text-[11px] font-medium text-[#6E5242] dark:text-[#C0B099]">
            {isAr ? 'إجمالي البلاغات' : 'Total Reports'}
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#2B1910] dark:text-[#FFFFFF]">
            {reports.length}
          </p>
        </div>

        <div className="col-span-2 lg:col-span-4 flex items-center">
          <div className="relative w-full">
            <Search
              className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#856856]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder={
                isAr
                  ? 'ابحث بالاسم أو البريد أو الدور أو UID...'
                  : 'Filter rows by name, email, role, or UID...'
              }
              className="h-11 w-full rounded-lg border border-[#D3C4AC] dark:border-[#4D3426] bg-[#FFFFFF] dark:bg-[#1A100B] ps-9 pe-3 text-sm text-[#2B1910] dark:text-[#FFFFFF] placeholder:text-[#856856] focus:outline-none focus:ring-2 focus:ring-[#D6C5AA]/50"
            />
          </div>
        </div>
      </div>

      {/* Excel-Style Spreadsheet Grid */}
      <div className="rounded-lg border border-[#E0D5C1] dark:border-[#3F2A1E] bg-[#F5F0E6] dark:bg-[#21150F] overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs whitespace-nowrap">
            <thead>
              {/* Row 1: Spreadsheet Column Letters */}
              <tr className="bg-[#EDE5D6] dark:bg-[#1A100B] text-[#6E5242] dark:text-[#C0B099] font-mono text-[11px]">
                <th className="sticky start-0 z-20 w-11 min-w-11 border-b border-e border-[#E0D5C1] dark:border-[#3F2A1E] bg-[#EDE5D6] dark:bg-[#1A100B] px-2 py-1.5 text-center font-semibold">
                  #
                </th>
                {letterHeaders.map((col, idx) => (
                  <th
                    key={col.key}
                    className={cn(
                      'border-b border-e border-[#E0D5C1] dark:border-[#3F2A1E] px-3 py-1.5 text-center font-semibold',
                      idx === 0 &&
                        'sticky start-11 z-20 bg-[#EDE5D6] dark:bg-[#1A100B] min-w-[116px] max-w-[140px] sm:min-w-[170px] sm:max-w-none'
                    )}
                  >
                    {col.key}
                  </th>
                ))}
              </tr>
              {/* Row 2: Field Names */}
              <tr className="bg-[#4A2C1D] dark:bg-[#2E1A10] text-[#FFFFFF]">
                <th className="sticky start-0 z-20 w-11 min-w-11 border-b border-e border-[#3A2115] dark:border-[#5E3A28] bg-[#4A2C1D] dark:bg-[#2E1A10] px-2 py-2 text-center font-semibold">
                  {isAr ? 'صف' : 'Row'}
                </th>
                {letterHeaders.map((col, idx) => (
                  <th
                    key={col.key}
                    className={cn(
                      'border-b border-e border-[#3A2115] dark:border-[#5E3A28] px-3 py-2 text-start font-semibold',
                      idx === 0 &&
                        'sticky start-11 z-20 bg-[#4A2C1D] dark:bg-[#2E1A10] min-w-[116px] max-w-[140px] sm:min-w-[170px] sm:max-w-none',
                      ['G', 'H', 'I', 'J'].includes(col.key) && 'text-end'
                    )}
                  >
                    {col.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filteredRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={letterHeaders.length + 1}
                    className="px-4 py-10 text-center text-sm text-[#6E5242] dark:text-[#C0B099]"
                  >
                    {loading
                      ? isAr
                        ? 'جارٍ تحميل السجلات من Firebase Firestore...'
                        : 'Loading rows from Firebase Firestore...'
                      : isAr
                        ? 'لا توجد صفوف مطابقة.'
                        : 'No matching user rows found.'}
                  </td>
                </tr>
              ) : (
                filteredRows.map((row, idx) => {
                  const isSelected = activeRow?.uid === row.uid;
                  return (
                    <tr
                      key={row.uid}
                      onClick={() => handleSelectRow(row)}
                      className={cn(
                        'cursor-pointer transition-colors',
                        isSelected
                          ? 'bg-[#4A2C1D] text-[#FFFFFF] dark:bg-[#D6C5AA] dark:text-[#2B1910]'
                          : 'bg-[#FFFFFF] text-[#2B1910] hover:bg-[#FAF7F2] dark:bg-[#21150F] dark:text-[#FFFFFF] dark:hover:bg-[#2C1C14]'
                      )}
                    >
                      {/* Sticky Row Index */}
                      <td
                        className={cn(
                          'sticky start-0 z-10 w-11 min-w-11 border-b border-e px-2 py-2.5 text-center font-mono font-semibold tabular-nums',
                          isSelected
                            ? 'bg-[#4A2C1D] text-[#FFFFFF] border-white/15 dark:bg-[#D6C5AA] dark:text-[#2B1910] dark:border-black/15'
                            : 'bg-[#FAF7F2] text-[#6E5242] border-[#E6DCCB] dark:bg-[#1A100B] dark:text-[#C0B099] dark:border-[#3F2A1E]'
                        )}
                      >
                        {idx + 1}
                      </td>

                      {/* A: Sticky Name */}
                      <td
                        title={row.name}
                        className={cn(
                          'sticky start-11 z-10 min-w-[116px] max-w-[140px] sm:min-w-[170px] sm:max-w-none truncate border-b border-e px-3 py-2.5 font-semibold',
                          isSelected
                            ? 'bg-[#4A2C1D] text-[#FFFFFF] border-white/15 dark:bg-[#D6C5AA] dark:text-[#2B1910] dark:border-black/15'
                            : 'bg-inherit border-[#E6DCCB] dark:border-[#3F2A1E]'
                        )}
                      >
                        {row.name}
                      </td>

                      {/* B: Email */}
                      <td
                        dir="ltr"
                        className={cn(
                          'border-b border-e px-3 py-2.5 font-mono text-start',
                          isSelected
                            ? 'border-white/15 dark:border-black/15'
                            : 'border-[#E6DCCB] dark:border-[#3F2A1E]'
                        )}
                      >
                        {row.email}
                      </td>

                      {/* C: Role */}
                      <td
                        className={cn(
                          'border-b border-e px-3 py-2.5',
                          isSelected
                            ? 'border-white/15 dark:border-black/15'
                            : 'border-[#E6DCCB] dark:border-[#3F2A1E]'
                        )}
                      >
                        <span
                          className={cn(
                            'inline-flex items-center rounded border px-2 py-0.5 font-mono text-[11px] font-medium',
                            row.roleKind === 'owner'
                              ? isSelected
                                ? 'border-[#D6C5AA] text-[#D6C5AA] dark:border-[#2B1910] dark:text-[#2B1910]'
                                : 'border-[#2B1910] text-[#2B1910] dark:border-[#FFFFFF] dark:text-[#FFFFFF]'
                              : row.roleKind === 'official'
                                ? isSelected
                                  ? 'border-[#D6C5AA] text-[#D6C5AA] dark:border-[#4A2C1D] dark:text-[#4A2C1D]'
                                  : 'border-[#4A2C1D] text-[#4A2C1D] dark:border-[#D6C5AA] dark:text-[#D6C5AA]'
                                : isSelected
                                  ? 'border-white/25 text-white/90 dark:border-black/25 dark:text-[#2B1910]'
                                  : 'border-transparent text-[#6E5242] dark:text-[#D9CBB5] px-0'
                          )}
                        >
                          {row.roleLabel}
                        </span>
                      </td>

                      {/* D: Status */}
                      <td
                        className={cn(
                          'border-b border-e px-3 py-2.5 font-mono text-[11px]',
                          isSelected
                            ? 'border-white/15 dark:border-black/15'
                            : row.statusRaw === 'pending_approval'
                              ? 'border-[#E6DCCB] dark:border-[#3F2A1E] text-[#9A5B04] dark:text-[#E4D7C3] font-semibold'
                              : 'border-[#E6DCCB] dark:border-[#3F2A1E]'
                        )}
                      >
                        {row.statusLabel}
                      </td>

                      {/* E: Department */}
                      <td
                        className={cn(
                          'border-b border-e px-3 py-2.5',
                          isSelected
                            ? 'border-white/15 dark:border-black/15'
                            : 'border-[#E6DCCB] dark:border-[#3F2A1E]'
                        )}
                      >
                        {row.departmentLabel}
                      </td>

                      {/* F: Center */}
                      <td
                        className={cn(
                          'border-b border-e px-3 py-2.5',
                          isSelected
                            ? 'border-white/15 dark:border-black/15'
                            : 'border-[#E6DCCB] dark:border-[#3F2A1E]'
                        )}
                      >
                        {row.centerLabel}
                      </td>

                      {/* G-J: Numeric Report Counters */}
                      {[row.totalReports, row.pendingReports, row.inProgressReports, row.resolvedReports].map(
                        (num, nIdx) => (
                          <td
                            key={nIdx}
                            className={cn(
                              'border-b border-e px-3 py-2.5 text-end font-mono tabular-nums',
                              isSelected
                                ? 'border-white/15 dark:border-black/15'
                                : 'border-[#E6DCCB] dark:border-[#3F2A1E]'
                            )}
                          >
                            {num}
                          </td>
                        )
                      )}

                      {/* K: Lang · Theme */}
                      <td
                        dir="ltr"
                        className={cn(
                          'border-b border-e px-3 py-2.5 font-mono text-start',
                          isSelected
                            ? 'border-white/15 dark:border-black/15'
                            : 'border-[#E6DCCB] dark:border-[#3F2A1E]'
                        )}
                      >
                        {row.langTheme}
                      </td>

                      {/* L: Last Active */}
                      <td
                        dir="ltr"
                        className={cn(
                          'border-b border-e px-3 py-2.5 font-mono text-start',
                          isSelected
                            ? 'border-white/15 dark:border-black/15'
                            : 'border-[#E6DCCB] dark:border-[#3F2A1E]'
                        )}
                      >
                        {row.lastActiveText}
                      </td>

                      {/* M: Unique UID */}
                      <td
                        dir="ltr"
                        className={cn(
                          'border-b px-3 py-2.5 font-mono text-[11px] text-start',
                          isSelected
                            ? 'border-white/15 dark:border-black/15 text-[#FFFFFF] dark:text-[#2B1910]'
                            : 'border-[#E6DCCB] dark:border-[#3F2A1E] text-[#4F3629] dark:text-[#D9CBB5]'
                        )}
                      >
                        {row.uid}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bottom Selected Row Inspector Panel (matches reference layout) */}
      {activeRow && (
        <div className="space-y-4 pt-2">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-[#E0D5C1] dark:border-[#3F2A1E] pb-3">
            <div className="space-y-0.5 min-w-0">
              <h2 className="text-lg font-bold text-[#4A2C1D] dark:text-[#FFFFFF] truncate">
                {activeRow.name}
              </h2>
              <p
                dir="ltr"
                className="font-mono text-xs text-[#6E5242] dark:text-[#D9CBB5] break-all text-start"
              >
                {activeRow.email} · UID: {activeRow.uid}
              </p>
            </div>
            <p className="font-mono text-xs text-[#6E5242] dark:text-[#D9CBB5] shrink-0">
              {isAr ? 'آخر نشاط:' : 'Last Active:'}{' '}
              <span dir="ltr">{activeRow.lastActiveText}</span> · {activeRow.langTheme}
            </p>
          </div>

          {/* 6 Crisp Inspector Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { label: isAr ? 'البلاغات' : 'Reports', value: String(activeRow.totalReports) },
              { label: isAr ? 'معلقة' : 'Pending', value: String(activeRow.pendingReports) },
              { label: isAr ? 'جارٍ التنفيذ' : 'In Progress', value: String(activeRow.inProgressReports) },
              { label: isAr ? 'محلولة' : 'Resolved', value: String(activeRow.resolvedReports) },
              { label: isAr ? 'الدور' : 'Role', value: activeRow.roleLabel },
              { label: isAr ? 'الحالة' : 'Status', value: activeRow.statusLabel },
            ].map((card) => (
              <div
                key={card.label}
                className="rounded-lg border border-[#E0D5C1] dark:border-[#3F2A1E] bg-[#F5F0E6] dark:bg-[#21150F] px-4 py-3"
              >
                <p className="text-[11px] font-medium text-[#6E5242] dark:text-[#C0B099]">
                  {card.label}
                </p>
                <p className="mt-1 text-sm font-bold text-[#2B1910] dark:text-[#FFFFFF] truncate">
                  {card.value}
                </p>
              </div>
            ))}
          </div>

          {/* Official Account Request Review Box (Accept / Deny directly from Workbook) */}
          {activeRow.officialRequest && (
            <div className="rounded-lg border border-[#E0D5C1] dark:border-[#3F2A1E] bg-[#F5F0E6] dark:bg-[#21150F] p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[#4A2C1D] dark:text-[#FFFFFF]">
                    {isAr
                      ? 'طلب حساب حكومي / مسؤول رسمي'
                      : 'Official Account Verification Request'}
                  </h3>
                  <p className="text-xs text-[#6E5242] dark:text-[#D9CBB5]">
                    {activeRow.officialRequest.jobTitle} · {activeRow.officialRequest.workPhone} ·{' '}
                    {getDeptLabel(activeRow.officialRequest.departmentId, language)} ·{' '}
                    {getCenterLabel(activeRow.officialRequest.centerId, language)}
                  </p>
                </div>
                <span className="inline-flex items-center rounded border border-[#D3C4AC] dark:border-[#4D3426] bg-[#FFFFFF] dark:bg-[#1A100B] px-2.5 py-0.5 font-mono text-[11px] font-semibold uppercase text-[#2B1910] dark:text-[#FFFFFF]">
                  {activeRow.officialRequest.status}
                </span>
              </div>

              <p className="rounded-md border border-[#E0D5C1] dark:border-[#3F2A1E] bg-[#FFFFFF] dark:bg-[#1A100B] px-3.5 py-2.5 text-xs text-[#4F3629] dark:text-[#EDE5D6] leading-relaxed">
                {activeRow.officialRequest.justification}
              </p>

              {isSafeFileUrl(activeRow.officialRequest.documentUrl) && (
                <StoredFileLink
                  url={activeRow.officialRequest.documentUrl}
                  fileName={activeRow.officialRequest.documentName || 'verification-document'}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4A2C1D] dark:text-[#D6C5AA] hover:underline"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {activeRow.officialRequest.documentName ||
                      (isAr ? 'عرض مستند التحقق' : 'Open verification document')}
                  </span>
                </StoredFileLink>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Select
                  label={isAr ? 'الجهة المعتمدة' : 'Assigned Department'}
                  value={reviewDept}
                  onChange={(e) => setReviewDept(e.target.value as IssueCategoryId)}
                  options={SAMPLE_CATEGORIES.map((c) => ({
                    value: c.id,
                    label: c.department[language],
                  }))}
                />
                <Select
                  label={isAr ? 'المركز المعتمد' : 'Assigned Center'}
                  value={reviewCenter}
                  onChange={(e) => setReviewCenter(e.target.value)}
                  options={[
                    {
                      value: 'all_governorate',
                      label: isAr ? 'جميع مراكز سوهاج' : 'All Sohag Governorate',
                    },
                    ...SOHAG_CENTERS.map((c) => ({
                      value: c.id,
                      label: c.name[language],
                    })),
                  ]}
                />
                <Select
                  label={isAr ? 'الدور الممنوح' : 'Assigned Role'}
                  value={reviewRole}
                  onChange={(e) =>
                    setReviewRole(e.target.value as 'department_officer' | 'super_admin')
                  }
                  options={[
                    {
                      value: 'department_officer',
                      label: isAr ? 'مسؤول جهة حكومية' : 'Department Official',
                    },
                    {
                      value: 'super_admin',
                      label: isAr ? 'إدارة عليا (Super Admin)' : 'Super Admin',
                    },
                  ]}
                />
              </div>

              <Input
                label={isAr ? 'ملاحظة القرار / سبب الرفض' : 'Review note / rejection reason'}
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
                placeholder={
                  isAr
                    ? 'اختياري عند القبول، وإلزامي (5 أحرف على الأقل) عند الرفض أو التعليق...'
                    : 'Optional when accepting; min 5 chars when denying or suspending...'
                }
              />

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <Button
                  variant="accent"
                  size="sm"
                  disabled={actionBusy}
                  onClick={() =>
                    void onApproveRequest(
                      activeRow.officialRequest!,
                      reviewDept,
                      reviewCenter,
                      reviewRole,
                      reviewNote
                    )
                  }
                >
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  <span>{isAr ? 'قبول واعتماد رسمي' : 'Accept & Approve Official'}</span>
                </Button>

                {activeRow.officialRequest.status === 'approved' ? (
                  <Button
                    variant="danger"
                    size="sm"
                    disabled={actionBusy}
                    onClick={() =>
                      void onSuspendRequest(activeRow.officialRequest!, reviewNote)
                    }
                  >
                    <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                    <span>{isAr ? 'تعليق الحساب' : 'Suspend Official'}</span>
                  </Button>
                ) : (
                  <Button
                    variant="danger"
                    size="sm"
                    disabled={actionBusy}
                    onClick={() =>
                      void onRejectRequest(activeRow.officialRequest!, reviewNote)
                    }
                  >
                    <XCircle className="h-4 w-4" aria-hidden="true" />
                    <span>{isAr ? 'رفض الطلب' : 'Deny Request'}</span>
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
