import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Building2,
  CheckCircle2,
  ClipboardList,
  Database,
  ExternalLink,
  FlaskConical,
  GitBranch,
  Inbox,
  MapPinned,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Tags,
  Trash2,
  UserCheck,
  XCircle,
} from 'lucide-react';
import {
  Button,
  Card,
  EmptyState,
  Input,
  Modal,
  ScrollReveal,
  Select,
  SkeletonTableRows,
  StatusBadge,
  Textarea,
} from '../components/ui';
import { AllReportsManager } from '../components/AllReportsManager';
import { OwnerDatabaseWorkbook } from '../components/OwnerDatabaseWorkbook';
import {
  MOCK_OFFICIAL_CATEGORY_ACCOUNTS,
  MOCK_TEST_ACCOUNTS,
  useAuth,
} from '../hooks/useAuth';
import { useNotifications } from '../hooks/useNotifications';
import { useToast } from '../hooks/useToast';
import { StoredFileLink } from '../components/StoredAttachment';
import { isSafeFileUrl } from '../utilities/url';
import type { AdminSection } from '../layouts/AdminLayout';
import {
  deleteCategory,
  deleteDepartment,
  deleteGeographicArea,
  listAllReportsForAdmin,
  listCategories,
  listDepartments,
  saveCategory,
  saveDepartment,
  saveGeographicArea,
  seedDefaultCategories,
  seedDefaultDepartments,
  subscribeAllReportsForAdmin,
} from '../services/adminCatalogService';
import {
  approveOfficialRequest,
  listAllUsersForAdmin,
  listAuditLogs,
  listOfficialRequests,
  rejectOfficialRequest,
  suspendOfficialAccount,
} from '../services/adminService';
import {
  findDistrict,
  getDistrictName,
  SOHAG_GEOGRAPHIC_AREAS,
} from '../services/geographicData';
import {
  OFFICIAL_DEPARTMENT_CATEGORIES,
  SAMPLE_CATEGORIES,
  SOHAG_CENTERS,
} from '../services/previewData';
import {
  deleteRoutingRule,
  listGeographicAreas,
  listRoutingRules,
  listUnmatchedReports,
  manualRouteReport,
  saveRoutingRule,
  seedDefaultRoutingRules,
  seedGeographicAreas,
} from '../services/routingService';
import type {
  AppShellRoute,
  AuditLog,
  CategoryRecord,
  CivicReport,
  DepartmentRecord,
  GeographicArea,
  IssueCategoryId,
  Language,
  OfficialRequest,
  OfficialRequestStatus,
  RoutingRule,
  UserProfile,
} from '../types';
import { cn } from '../utilities/cn';
import { isWithinSohagBounds } from '../utilities/geo';

interface SuperAdminQueuePageProps {
  language: Language;
  activeSection?: AdminSection;
  onSelectSection?: (section: AdminSection) => void;
  onNavigate?: (route: AppShellRoute) => void;
  onOpenDeptConsole?: (deptId: IssueCategoryId) => void;
  initialReportId?: string | null;
  initialReportTab?: 'details' | 'chat';
  onClearInitialReportId?: () => void;
}

function mapStatusToBadge(status: OfficialRequestStatus) {
  if (status === 'approved') return 'resolved' as const;
  if (status === 'rejected' || status === 'suspended') return 'rejected' as const;
  return 'review' as const;
}

function formatTs(value: unknown, language: Language): string {
  if (
    value &&
    typeof value === 'object' &&
    'toDate' in value &&
    typeof (value as { toDate?: () => Date }).toDate === 'function'
  ) {
    return (value as { toDate: () => Date })
      .toDate()
      .toLocaleString(language === 'ar' ? 'ar-EG' : 'en-US', {
        dateStyle: 'medium',
        timeStyle: 'short',
      });
  }
  return '—';
}

export function SuperAdminQueuePage({
  language,
  activeSection: controlledSection,
  onSelectSection,
  onNavigate,
  onOpenDeptConsole,
  initialReportId,
  initialReportTab = 'details',
  onClearInitialReportId,
}: SuperAdminQueuePageProps) {
  const {
    firebaseUser,
    profile,
    mockOfficialRequest,
    enterTestAccount,
    enterMockCategoryOfficial,
    setMockOfficialRequest,
  } = useAuth();
  const { showToast } = useToast();
  const { notifyAction, suppressReportEvent } = useNotifications();
  const isAr = language === 'ar';

  const [internalTab, setInternalTab] = useState<AdminSection>('queue');
  const tab = controlledSection ?? internalTab;
  const setTab = (next: AdminSection) => {
    setInternalTab(next);
    onSelectSection?.(next);
  };

  const [statusFilter, setStatusFilter] = useState<'all' | OfficialRequestStatus>('all');
  const [officialCategoryFilter, setOfficialCategoryFilter] = useState<'all' | IssueCategoryId>('all');
  const [reportsInitialCategory, setReportsInitialCategory] = useState<'all' | IssueCategoryId | 'unassigned'>('all');
  const [auditFilter, setAuditFilter] = useState('');
  const [requests, setRequests] = useState<OfficialRequest[]>([]);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [unmatchedReports, setUnmatchedReports] = useState<CivicReport[]>([]);
  const [allReports, setAllReports] = useState<CivicReport[]>([]);
  const [departments, setDepartments] = useState<DepartmentRecord[]>([]);
  const [categories, setCategories] = useState<CategoryRecord[]>([]);
  const [routingRules, setRoutingRules] = useState<RoutingRule[]>([]);
  const [geoAreas, setGeoAreas] = useState<GeographicArea[]>(SOHAG_GEOGRAPHIC_AREAS);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  // Official inspector modal
  const [selected, setSelected] = useState<OfficialRequest | null>(null);
  const [assignDept, setAssignDept] = useState<IssueCategoryId>('roads');
  const [assignCenter, setAssignCenter] = useState('sohag');
  const [assignRole, setAssignRole] = useState<'department_officer' | 'super_admin'>(
    'department_officer'
  );
  const [reviewNote, setReviewNote] = useState('');

  // Unmatched Report Routing modal
  const [selectedReport, setSelectedReport] = useState<CivicReport | null>(null);
  const [routeTargetDept, setRouteTargetDept] = useState<IssueCategoryId>('roads');
  const [routeNote, setRouteNote] = useState('');

  // Department CRUD form
  const [deptId, setDeptId] = useState('');
  const [deptNameEn, setDeptNameEn] = useState('');
  const [deptNameAr, setDeptNameAr] = useState('');
  const [deptSla, setDeptSla] = useState('48');
  const [deptDescEn, setDeptDescEn] = useState('');

  // Category CRUD form
  const [catId, setCatId] = useState('');
  const [catNameEn, setCatNameEn] = useState('');
  const [catNameAr, setCatNameAr] = useState('');
  const [catDeptId, setCatDeptId] = useState<IssueCategoryId>('roads');
  const [catSeverity, setCatSeverity] = useState('3');

  // Geographic Area CRUD form
  const [geoId, setGeoId] = useState('');
  const [geoNameEn, setGeoNameEn] = useState('');
  const [geoNameAr, setGeoNameAr] = useState('');
  const [geoLat, setGeoLat] = useState('26.5569');
  const [geoLng, setGeoLng] = useState('31.6948');
  const [geoVillagesText, setGeoVillagesText] = useState('');

  // Routing Rule form
  const [ruleCategory, setRuleCategory] = useState<IssueCategoryId>('roads');
  const [ruleDistrict, setRuleDistrict] = useState('all_governorate');
  const [ruleVillage, setRuleVillage] = useState('');
  const [ruleDept, setRuleDept] = useState<IssueCategoryId>('roads');
  const [rulePriority, setRulePriority] = useState('10');
  const [ruleDesc, setRuleDesc] = useState('');

  const actor = useMemo(
    () => ({
      uid: firebaseUser?.uid ?? '',
      email: firebaseUser?.email ?? '',
      name: profile?.displayName || firebaseUser?.displayName || 'Super Admin',
    }),
    [firebaseUser, profile]
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [reqs, usersList, unmatched, rules, areas, logs, depts, cats, reports] =
        await Promise.all([
          listOfficialRequests(),
          listAllUsersForAdmin().catch(() => []),
          listUnmatchedReports().catch(() => []),
          listRoutingRules().catch(() => []),
          listGeographicAreas().catch(() => SOHAG_GEOGRAPHIC_AREAS),
          listAuditLogs(),
          listDepartments().catch(() => []),
          listCategories().catch(() => []),
          listAllReportsForAdmin().catch(() => []),
        ]);
      setRequests(reqs);
      setAllUsers(usersList);
      setUnmatchedReports(unmatched);
      setRoutingRules(rules);
      setGeoAreas(areas);
      setAuditLogs(logs);
      setDepartments(depts);
      setCategories(cats);
      setAllReports(reports);
    } catch (err) {
      setErrorMsg(
        isAr
          ? 'تعذر تحميل بيانات الإدارة العليا. تأكد من صلاحية حسابك.'
          : 'Unable to load admin console data. Confirm your Super Admin permissions.'
      );
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [isAr]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Real-time stream of ALL citizen reports so Super Admin sees every problem immediately
  useEffect(() => {
    if (!firebaseUser) return;
    const unsub = subscribeAllReportsForAdmin(
      (liveReports) => {
        setAllReports(liveReports);
        setUnmatchedReports(liveReports.filter((r) => r.status === 'under_review'));
      },
      () => undefined
    );
    return unsub;
  }, [firebaseUser]);

  const handleActivateSevenDepartmentsAndRouting = async () => {
    setActionBusy(true);
    try {
      await Promise.all([
        seedDefaultDepartments(actor),
        seedDefaultCategories(actor),
        seedGeographicAreas(),
        seedDefaultRoutingRules(actor),
      ]);
      showToast({
        variant: 'success',
        title: isAr
          ? 'تم تفعيل القطاعات السبعة الرسمية والتوجيه التلقائي'
          : 'Activated all 7 official departments & auto-routing rules',
      });
      await loadData();
    } catch {
      showToast({
        variant: 'error',
        title: isAr ? 'تعذر تفعيل القطاعات والقواعد' : 'Failed to activate departments & routing',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const openInspector = (req: OfficialRequest) => {
    setSelected(req);
    setAssignDept(req.assignedDepartmentId || req.departmentId);
    setAssignCenter(req.assignedCenterId || req.centerId);
    setAssignRole(req.assignedRole || 'department_officer');
    setReviewNote(req.reviewNote || '');
  };

  const handleApprove = async () => {
    if (!firebaseUser || !selected) return;
    setActionBusy(true);
    try {
      await approveOfficialRequest(
        actor,
        selected,
        assignDept,
        assignCenter,
        assignRole,
        reviewNote
      );
      notifyAction({
        type: 'official_approved',
        variant: 'success',
        titleEn: `Approved official: ${selected.fullName}`,
        titleAr: `تم اعتماد الحساب الحكومي: ${selected.fullName}`,
        bodyEn: `${selected.email} → ${assignDept}`,
        bodyAr: `${selected.email} ← ${assignDept}`,
        targetRoute: 'admin',
        targetTab: 'queue',
      });
      setSelected(null);
      await loadData();
    } catch {
      showToast({ variant: 'error', title: isAr ? 'فشل تنفيذ الاعتماد' : 'Approval failed' });
    } finally {
      setActionBusy(false);
    }
  };

  const handleReject = async () => {
    if (!firebaseUser || !selected) return;
    if (reviewNote.trim().length < 5) {
      showToast({
        variant: 'warning',
        title: isAr
          ? 'يرجى كتابة سبب الرفض (5 أحرف على الأقل)'
          : 'Enter a rejection reason (min 5 chars)',
      });
      return;
    }
    setActionBusy(true);
    try {
      await rejectOfficialRequest(actor, selected, reviewNote);
      notifyAction({
        type: 'official_rejected',
        variant: 'warning',
        titleEn: `Rejected official request: ${selected.fullName}`,
        titleAr: `تم رفض طلب الحساب: ${selected.fullName}`,
        bodyEn: 'Applicant notified.',
        bodyAr: 'تم إشعار مقدم الطلب.',
        targetRoute: 'admin',
        targetTab: 'queue',
      });
      setSelected(null);
      await loadData();
    } catch {
      showToast({ variant: 'error', title: isAr ? 'فشل رفض الطلب' : 'Rejection failed' });
    } finally {
      setActionBusy(false);
    }
  };

  const handleSuspend = async () => {
    if (!firebaseUser || !selected) return;
    if (reviewNote.trim().length < 5) {
      showToast({
        variant: 'warning',
        title: isAr
          ? 'يرجى كتابة سبب التعليق (5 أحرف على الأقل)'
          : 'Enter a suspension reason (min 5 chars)',
      });
      return;
    }
    setActionBusy(true);
    try {
      await suspendOfficialAccount(actor, selected, reviewNote);
      notifyAction({
        type: 'official_suspended',
        variant: 'warning',
        titleEn: `Suspended official: ${selected.fullName}`,
        titleAr: `تم تعليق الحساب الحكومي: ${selected.fullName}`,
        bodyEn: 'Account access revoked and user notified.',
        bodyAr: 'تم تعليق الصلاحيات وإشعار المستخدم.',
        targetRoute: 'admin',
        targetTab: 'queue',
      });
      setSelected(null);
      await loadData();
    } catch {
      showToast({ variant: 'error', title: isAr ? 'فشل تعليق الحساب' : 'Suspension failed' });
    } finally {
      setActionBusy(false);
    }
  };

  const handleManualRoute = async () => {
    if (!firebaseUser || !selectedReport) return;
    setActionBusy(true);
    try {
      suppressReportEvent(selectedReport.id);
      await manualRouteReport(actor, selectedReport, routeTargetDept, routeNote);
      notifyAction({
        type: 'report_update',
        variant: 'success',
        titleEn: `Routed ${selectedReport.referenceNumber} → ${routeTargetDept}`,
        titleAr: `تم توجيه البلاغ ${selectedReport.referenceNumber} إلى ${routeTargetDept}`,
        bodyEn: 'Citizen and department notified.',
        bodyAr: 'تم إشعار المواطن والقطاع المختص.',
        targetRoute: 'admin',
        targetTab: 'reports',
        targetReportId: selectedReport.id,
      });
      setSelectedReport(null);
      setRouteNote('');
      await loadData();
    } catch {
      showToast({ variant: 'error', title: isAr ? 'تعذر توجيه البلاغ' : 'Failed to route report' });
    } finally {
      setActionBusy(false);
    }
  };

  // ---------------- CRUD HANDLERS ----------------
  const handleSaveDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deptId.trim() || !deptNameEn.trim() || !deptNameAr.trim()) return;
    setActionBusy(true);
    try {
      await saveDepartment(
        {
          id: deptId.trim(),
          nameEn: deptNameEn,
          nameAr: deptNameAr,
          descriptionEn: deptDescEn,
          slaHours: Number(deptSla) || 48,
          active: true,
        },
        actor
      );
      setDeptId('');
      setDeptNameEn('');
      setDeptNameAr('');
      setDeptDescEn('');
      notifyAction({
        type: 'system',
        variant: 'success',
        titleEn: `Department saved: ${deptNameEn}`,
        titleAr: `تم حفظ القطاع: ${deptNameAr}`,
        targetRoute: 'admin',
        targetTab: 'catalog',
      });
      await loadData();
    } catch {
      showToast({ variant: 'error', title: isAr ? 'تعذر حفظ الجهة' : 'Failed to save department' });
    } finally {
      setActionBusy(false);
    }
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catId.trim() || !catNameEn.trim() || !catNameAr.trim()) return;
    setActionBusy(true);
    try {
      await saveCategory(
        {
          id: catId.trim(),
          nameEn: catNameEn,
          nameAr: catNameAr,
          departmentId: catDeptId,
          severityWeight: Number(catSeverity) || 3,
          active: true,
        },
        actor
      );
      setCatId('');
      setCatNameEn('');
      setCatNameAr('');
      notifyAction({
        type: 'system',
        variant: 'success',
        titleEn: `Category saved: ${catNameEn}`,
        titleAr: `تم حفظ الفئة: ${catNameAr}`,
        targetRoute: 'admin',
        targetTab: 'catalog',
      });
      await loadData();
    } catch {
      showToast({ variant: 'error', title: isAr ? 'تعذر حفظ الفئة' : 'Failed to save category' });
    } finally {
      setActionBusy(false);
    }
  };

  const handleSaveGeoArea = async (e: React.FormEvent) => {
    e.preventDefault();
    const latNum = Number(geoLat);
    const lngNum = Number(geoLng);
    if (!geoId.trim() || !geoNameEn.trim() || !geoNameAr.trim()) return;
    if (!isWithinSohagBounds(latNum, lngNum)) {
      showToast({
        variant: 'warning',
        title: isAr
          ? 'الإحداثيات يجب أن تكون داخل حدود سوهاج (26.08–26.98، 31.18–32.35).'
          : 'Coordinates must lie within Sohag Governorate bounds (26.08–26.98, 31.18–32.35).',
      });
      return;
    }
    const villages = geoVillagesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 100)
      .map((name, idx) => ({
        id: `${geoId.trim().toLowerCase()}_v${idx + 1}`,
        nameEn: name,
        nameAr: name,
      }));
    setActionBusy(true);
    try {
      await saveGeographicArea(
        {
          id: geoId.trim(),
          type: 'district',
          nameEn: geoNameEn,
          nameAr: geoNameAr,
          lat: latNum,
          lng: lngNum,
          active: true,
          villages,
        },
        actor
      );
      setGeoId('');
      setGeoNameEn('');
      setGeoNameAr('');
      setGeoVillagesText('');
      notifyAction({
        type: 'system',
        variant: 'success',
        titleEn: `Geographic area saved: ${geoNameEn}`,
        titleAr: `تم حفظ المركز الجغرافي: ${geoNameAr}`,
        targetRoute: 'admin',
        targetTab: 'catalog',
      });
      await loadData();
    } catch {
      showToast({ variant: 'error', title: isAr ? 'تعذر حفظ المركز' : 'Failed to save area' });
    } finally {
      setActionBusy(false);
    }
  };

  const handleSeedGeoAndRules = async () => {
    setActionBusy(true);
    try {
      const [areasCount, rulesCount] = await Promise.all([
        seedGeographicAreas(),
        seedDefaultRoutingRules(actor),
      ]);
      notifyAction({
        type: 'system',
        variant: 'success',
        titleEn: `Seeded ${areasCount} districts & ${rulesCount} routing rules`,
        titleAr: `تم تهيئة ${areasCount} مركزاً و ${rulesCount} قاعدة توجيه`,
        targetRoute: 'admin',
        targetTab: 'routing',
      });
      await loadData();
    } catch {
      showToast({ variant: 'error', title: isAr ? 'تعذر تهيئة القواعد' : 'Failed to seed geography/rules' });
    } finally {
      setActionBusy(false);
    }
  };

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionBusy(true);
    try {
      const suffix = ruleVillage || ruleDistrict;
      await saveRoutingRule(
        {
          id: `rule-${ruleCategory}-${suffix}-${Date.now().toString(36)}`
            .replace(/[^a-zA-Z0-9_-]/g, '-')
            .slice(0, 80),
          category: ruleCategory,
          districtId: ruleDistrict,
          villageId: ruleVillage || undefined,
          departmentId: ruleDept,
          priority: Number(rulePriority) || 10,
          active: true,
          description: ruleDesc.trim() || undefined,
        },
        actor
      );
      setRuleDesc('');
      notifyAction({
        type: 'system',
        variant: 'success',
        titleEn: `Routing rule saved (${ruleCategory} → ${ruleDept})`,
        titleAr: `تم حفظ قاعدة التوجيه (${ruleCategory} ← ${ruleDept})`,
        targetRoute: 'admin',
        targetTab: 'routing',
      });
      await loadData();
    } catch {
      showToast({ variant: 'error', title: isAr ? 'تعذر حفظ القاعدة' : 'Failed to save routing rule' });
    } finally {
      setActionBusy(false);
    }
  };

  // Analytics aggregations
  const adminStats = useMemo(() => {
    const byStatus: Record<string, number> = {};
    const byCategory: Record<string, number> = {};
    const byDept: Record<string, number> = {};
    const byDistrict: Record<string, number> = {};

    for (const r of allReports) {
      byStatus[r.status] = (byStatus[r.status] ?? 0) + 1;
      byCategory[r.category] = (byCategory[r.category] ?? 0) + 1;
      byDept[r.departmentId] = (byDept[r.departmentId] ?? 0) + 1;
      const dist = r.districtId || r.centerId || 'sohag';
      byDistrict[dist] = (byDistrict[dist] ?? 0) + 1;
    }

    return {
      totalReports: allReports.length,
      resolved: byStatus['resolved'] ?? 0,
      unmatched: unmatchedReports.length,
      byStatus: Object.entries(byStatus).sort((a, b) => b[1] - a[1]),
      byCategory: Object.entries(byCategory).sort((a, b) => b[1] - a[1]),
      byDept: Object.entries(byDept).sort((a, b) => b[1] - a[1]),
      byDistrict: Object.entries(byDistrict).sort((a, b) => b[1] - a[1]),
    };
  }, [allReports, unmatchedReports.length]);

  const filteredRequests = requests.filter((r) => {
    if (statusFilter !== 'all' && r.status !== statusFilter) return false;
    if (officialCategoryFilter !== 'all') {
      const effectiveDept = r.assignedDepartmentId || r.departmentId;
      if (effectiveDept !== officialCategoryFilter) return false;
    }
    return true;
  });

  const filteredLogs = useMemo(() => {
    const q = auditFilter.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter(
      (l) =>
        l.action.toLowerCase().includes(q) ||
        l.actorEmail.toLowerCase().includes(q) ||
        (l.targetEmail ?? '').toLowerCase().includes(q) ||
        l.details.toLowerCase().includes(q)
    );
  }, [auditLogs, auditFilter]);

  const pendingCount = requests.filter((r) => r.status === 'pending').length;
  const approvedCount = requests.filter((r) => r.status === 'approved').length;
  const selectedDistrictForRule = findDistrict(ruleDistrict);

  const statusLabel = (s: OfficialRequestStatus) =>
    isAr
      ? { pending: 'بانتظار المراجعة', approved: 'معتمد', rejected: 'مرفوض', suspended: 'معلق' }[s]
      : { pending: 'Pending', approved: 'Approved', rejected: 'Rejected', suspended: 'Suspended' }[s];

  if (tab === 'database') {
    return (
      <div key="database" className="animate-section-enter">
        <OwnerDatabaseWorkbook
          language={language}
          ownerEmail={firebaseUser?.email ?? ''}
          users={allUsers}
          officialRequests={requests}
          reports={allReports}
          loading={loading}
          actionBusy={actionBusy}
          onRefresh={loadData}
          onBack={() => setTab('queue')}
          onApproveRequest={async (req, dept, center, role, note) => {
            if (!firebaseUser) return;
            setActionBusy(true);
            try {
              await approveOfficialRequest(actor, req, dept, center, role, note);
              showToast({
                variant: 'success',
                title: isAr ? 'تم اعتماد الحساب الحكومي' : 'Official account approved',
                description: req.email,
              });
              await loadData();
            } catch {
              showToast({
                variant: 'error',
                title: isAr ? 'فشل تنفيذ الاعتماد' : 'Approval failed',
              });
            } finally {
              setActionBusy(false);
            }
          }}
          onRejectRequest={async (req, reason) => {
            if (!firebaseUser) return;
            if (reason.trim().length < 5) {
              showToast({
                variant: 'warning',
                title: isAr
                  ? 'يرجى كتابة سبب الرفض (5 أحرف على الأقل)'
                  : 'Enter a rejection reason (min 5 chars)',
              });
              return;
            }
            setActionBusy(true);
            try {
              await rejectOfficialRequest(actor, req, reason);
              showToast({
                variant: 'warning',
                title: isAr
                  ? 'تم رفض الطلب وإشعار مقدم الطلب'
                  : 'Request rejected and applicant notified',
              });
              await loadData();
            } catch {
              showToast({
                variant: 'error',
                title: isAr ? 'فشل رفض الطلب' : 'Rejection failed',
              });
            } finally {
              setActionBusy(false);
            }
          }}
          onSuspendRequest={async (req, reason) => {
            if (!firebaseUser) return;
            if (reason.trim().length < 5) {
              showToast({
                variant: 'warning',
                title: isAr
                  ? 'يرجى كتابة سبب التعليق (5 أحرف على الأقل)'
                  : 'Enter a suspension reason (min 5 chars)',
              });
              return;
            }
            setActionBusy(true);
            try {
              await suspendOfficialAccount(actor, req, reason);
              showToast({
                variant: 'warning',
                title: isAr ? 'تم تعليق صلاحيات الحساب' : 'Official account suspended',
              });
              await loadData();
            } catch {
              showToast({
                variant: 'error',
                title: isAr ? 'فشل تعليق الحساب' : 'Suspension failed',
              });
            } finally {
              setActionBusy(false);
            }
          }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-[#4A2C1D] dark:text-[#FFFFFF]">
            {isAr ? 'مركز القيادة والمراجعة (الإدارة العليا)' : 'Super Admin Console'}
          </h1>
          <p className="text-sm text-[#4F3629] dark:text-[#EDE5D6]">
            {isAr
              ? 'إدارة الجهات والفئات والمناطق الجغرافية وقواعد التوجيه واعتماد المسؤولين وسجل التدقيق غير القابل للتعديل.'
              : 'Full CRUD governance for departments, categories, Sohag areas, routing rules, official RBAC approvals, analytics, and immutable audit logs.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="accent"
            size="sm"
            onClick={() => {
              setReportsInitialCategory('all');
              setTab('reports');
            }}
          >
            <Inbox className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {isAr
                ? `كل بلاغات المواطنين (${allReports.length})`
                : `All Reports (${allReports.length})`}
            </span>
          </Button>
          <Button variant="primary" size="sm" onClick={() => setTab('database')}>
            <Database className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isAr ? 'قاعدة البيانات (Excel)' : 'Owner Workbook'}</span>
          </Button>
          <Button variant="outline" size="sm" onClick={() => void loadData()} disabled={loading}>
            <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
            <span>{isAr ? 'تحديث' : 'Refresh'}</span>
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {[
          { label: isAr ? 'طلبات معلقة' : 'Pending Officials', value: pendingCount },
          { label: isAr ? 'مسؤولون معتمدون' : 'Approved Officials', value: approvedCount },
          { label: isAr ? 'بلاغات للمراجعة' : 'Unmatched Queue', value: unmatchedReports.length },
          { label: isAr ? 'إجمالي البلاغات' : 'Total Reports', value: allReports.length },
          { label: isAr ? 'قواعد التوجيه' : 'Routing Rules', value: routingRules.length },
        ].map((item, idx) => (
          <ScrollReveal key={item.label} variant="scale" delayMs={idx * 45}>
            <Card padding="sm" className="h-full">
              <p className="text-xs text-[#6E5242] dark:text-[#D9CBB5]">{item.label}</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-[#4A2C1D] dark:text-[#D6C5AA]">
                {item.value}
              </p>
            </Card>
          </ScrollReveal>
        ))}
      </div>

      {/* Responsive Tab Strip (synced with sidebar) */}
      <div className="flex flex-wrap items-center gap-1 rounded-md bg-[#F5F0E6] dark:bg-[#1A100B] p-1 border border-[#E0D5C1] dark:border-[#3F2A1E]">
        {(
          [
            { id: 'queue', label: isAr ? 'المسؤولون' : 'Officials', Icon: ShieldCheck },
            { id: 'reports', label: isAr ? `كل البلاغات (${allReports.length})` : `All Reports (${allReports.length})`, Icon: Inbox },
            { id: 'mock-officials', label: isAr ? 'حسابات تجريبية (7)' : 'Mock Officials (7)', Icon: FlaskConical },
            { id: 'database', label: isAr ? 'القاعدة (Excel)' : 'Workbook', Icon: Database },
            { id: 'unmatched', label: isAr ? `المراجعة (${unmatchedReports.length})` : `Review (${unmatchedReports.length})`, Icon: MapPinned },
            { id: 'departments', label: isAr ? 'الجهات' : 'Departments', Icon: Building2 },
            { id: 'categories', label: isAr ? 'الفئات' : 'Categories', Icon: Tags },
            { id: 'geography', label: isAr ? 'الجغرافيا' : 'Areas', Icon: MapPinned },
            { id: 'routing', label: isAr ? 'التوجيه' : 'Routing', Icon: GitBranch },
            { id: 'analytics', label: isAr ? 'التحليلات' : 'Analytics', Icon: BarChart3 },
            { id: 'audit', label: isAr ? 'التدقيق' : 'Audit Logs', Icon: ClipboardList },
          ] as const
        ).map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-medium cursor-pointer transition-colors whitespace-nowrap',
              tab === id
                ? 'bg-[#FFFFFF] dark:bg-[#2C1C14] text-[#4A2C1D] dark:text-[#D6C5AA] shadow-sm'
                : 'text-[#4F3629] dark:text-[#D9CBB5]'
            )}
          >
            <Icon className="h-3.5 w-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-md border border-[#EABAB5] dark:border-[#5A2420] bg-[#FDEEEC] dark:bg-[#2A1514] px-4 py-3 text-xs text-[#9A251B] dark:text-[#F59C95]"
        >
          {errorMsg}
        </div>
      )}

      <div key={tab} className="animate-section-enter">
        {loading ? (
          <SkeletonTableRows rows={4} />
        ) : tab === 'mock-officials' ? (
        <div className="space-y-5">
          <ScrollReveal variant="scale">
          <Card
            padding="md"
            className="border-[#D6C5AA]/70 dark:border-[#6B482F] bg-[#FAF7F2] dark:bg-[#2C1C14] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <FlaskConical className="h-4 w-4 text-[#7A4E2D] dark:text-[#D6C5AA]" aria-hidden="true" />
                <h2 className="text-base font-bold text-[#4A2C1D] dark:text-[#FFFFFF]">
                  {isAr
                    ? 'حسابات تجريبية لمسؤولي القطاعات السبعة'
                    : 'Mock Official Accounts — All 7 Categories'}
                </h2>
              </div>
              <p className="text-xs text-[#4F3629] dark:text-[#EDE5D6]">
                {isAr
                  ? 'اضغط على أي حساب لتجربة لوحة تحكم هذا القطاع معزولة تماماً (مشاهدة البلاغات، الرد في المحادثة، تعليم كمُحَل) أو لتجربة نموذج الطلب دون إضافة كلمات مرور وهمية أو تعديل قاعدة البيانات الحقيقية.'
                  : 'Launch any category official below to test their isolated console (view reports, chat with citizens, mark solved) or applicant flow safely in sandbox mode without fake passwords or polluting live Firestore data.'}
              </p>
            </div>
            <Button
              variant="accent"
              size="sm"
              onClick={() => {
                enterTestAccount('citizen');
                onNavigate?.('citizen');
              }}
            >
              <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isAr ? 'تجربة حساب المواطن' : 'Launch Citizen Demo'}</span>
            </Button>
          </Card>
          </ScrollReveal>

          {/* Mobile & Tablet Cards */}
          <div className="lg:hidden space-y-3">
            {MOCK_OFFICIAL_CATEGORY_ACCOUNTS.map((acct, index) => {
              const catMeta = OFFICIAL_DEPARTMENT_CATEGORIES.find(
                (c) => c.id === acct.categoryId
              );
              const catReports = allReports.filter(
                (r) => r.category === acct.categoryId || r.departmentId === acct.categoryId
              );
              const openCount = catReports.filter(
                (r) => r.status !== 'resolved' && r.status !== 'rejected'
              ).length;
              const solvedCount = catReports.filter((r) => r.status === 'resolved').length;
              return (
                <ScrollReveal key={acct.uid} variant="scale" delayMs={Math.min(index, 5) * 40}>
                  <Card padding="md" className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] font-semibold text-[#6E5242] dark:text-[#D9CBB5]">
                          #{index + 1}
                        </span>
                        <p className="text-sm font-bold text-[#4A2C1D] dark:text-[#FFFFFF] truncate">
                          {catMeta ? catMeta.name[language] : acct.categoryId}
                        </p>
                      </div>
                      <p className="text-[11px] text-[#6E5242] dark:text-[#D9CBB5]">
                        {catMeta ? catMeta.department[language] : acct.categoryId}
                      </p>
                    </div>
                    <span className="shrink-0 rounded bg-[#F5F0E6] dark:bg-[#2C1C14] px-2 py-0.5 text-[11px] font-medium text-[#4F3629] dark:text-[#EDE5D6]">
                      {getDistrictName(acct.centerId, language)}
                    </span>
                  </div>

                  <div className="space-y-0.5 text-xs">
                    <p className="font-semibold text-[#2B1910] dark:text-[#FFFFFF]">
                      {acct.displayName} ·{' '}
                      <span className="font-normal text-[#6E5242] dark:text-[#D9CBB5]">
                        {isAr ? acct.jobTitleAr : acct.jobTitleEn}
                      </span>
                    </p>
                    <p dir="ltr" className="font-mono text-[11px] text-[#4F3629] dark:text-[#EDE5D6] break-all">
                      {acct.email}
                    </p>
                    <p dir="ltr" className="font-mono text-[10px] text-[#6E5242] dark:text-[#D9CBB5] break-all">
                      UID: {acct.uid}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[11px] tabular-nums">
                    <span className="rounded bg-[#FAF7F2] dark:bg-[#291B13] px-2 py-0.5 font-semibold text-[#2B1910] dark:text-[#FFFFFF]">
                      {catReports.length} {isAr ? 'إجمالي' : 'total'}
                    </span>
                    <span className="rounded bg-[#EFE7DA] dark:bg-[#2C1C14] px-2 py-0.5 text-[#4A2C1D] dark:text-[#D6C5AA]">
                      {openCount} {isAr ? 'مفتوح' : 'open'}
                    </span>
                    <span className="rounded bg-[#EEF8F2] dark:bg-[#10261A] px-2 py-0.5 text-[#156B3E] dark:text-[#6AD199]">
                      {solvedCount} {isAr ? 'محلول' : 'solved'}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-[#E0D5C1] dark:border-[#3F2A1E]">
                    <Button
                      variant="accent"
                      size="sm"
                      onClick={() => {
                        enterMockCategoryOfficial(acct.categoryId, 'approved');
                        onOpenDeptConsole?.(acct.categoryId);
                      }}
                    >
                      {isAr ? 'فتح لوحة القطاع' : 'Open Console'}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        enterMockCategoryOfficial(acct.categoryId, 'pending');
                        onNavigate?.('official-request');
                      }}
                    >
                      {isAr ? 'نموذج الطلب' : 'Request Form'}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        enterMockCategoryOfficial(acct.categoryId, 'pending');
                        onNavigate?.('pending-approval');
                      }}
                    >
                      {isAr ? 'الانتظار' : 'Pending'}
                    </Button>
                  </div>
                </Card>
                </ScrollReveal>
              );
            })}
          </div>

          <ScrollReveal variant="tilt" delayMs={50}>
          <div className="hidden lg:block overflow-x-auto rounded-lg border border-[#D3C4AC] dark:border-[#4D3426] bg-[#FFFFFF] dark:bg-[#21150F]">
            <table className="w-full min-w-[920px] text-start border-collapse">
              <thead>
                <tr className="border-b border-[#E0D5C1] dark:border-[#3F2A1E] bg-[#F5F0E6] dark:bg-[#1A100B] text-[11px] font-semibold uppercase tracking-wide text-[#4F3629] dark:text-[#D9CBB5]">
                  <th className="px-3.5 py-2.5 text-start">#</th>
                  <th className="px-3.5 py-2.5 text-start">{isAr ? 'القطاع / الإدارة' : 'Category & Dept'}</th>
                  <th className="px-3.5 py-2.5 text-start">{isAr ? 'اسم الحساب التجريبي' : 'Mock Official'}</th>
                  <th className="px-3.5 py-2.5 text-start">{isAr ? 'البريد الإلكتروني و UID' : 'Mock Email & UID'}</th>
                  <th className="px-3.5 py-2.5 text-start">{isAr ? 'المركز' : 'District'}</th>
                  <th className="px-3.5 py-2.5 text-start">{isAr ? 'البلاغات الحية' : 'Live Reports'}</th>
                  <th className="px-3.5 py-2.5 text-end">{isAr ? 'تجربة الحساب' : 'Launch Sandbox'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E0D5C1] dark:divide-[#3F2A1E] text-xs">
                {MOCK_OFFICIAL_CATEGORY_ACCOUNTS.map((acct, index) => {
                  const catMeta = OFFICIAL_DEPARTMENT_CATEGORIES.find(
                    (c) => c.id === acct.categoryId
                  );
                  const catReports = allReports.filter(
                    (r) => r.category === acct.categoryId || r.departmentId === acct.categoryId
                  );
                  const openCount = catReports.filter(
                    (r) => r.status !== 'resolved' && r.status !== 'rejected'
                  ).length;
                  const solvedCount = catReports.filter((r) => r.status === 'resolved').length;
                  return (
                    <tr
                      key={acct.uid}
                      className="hover:bg-[#FAF7F2] dark:hover:bg-[#2C1C14]/80 transition-colors align-middle"
                    >
                      <td className="px-3.5 py-3 font-mono text-[#6E5242] dark:text-[#D9CBB5]">{index + 1}</td>
                      <td className="px-3.5 py-3 whitespace-nowrap">
                        <p className="font-bold text-[#4A2C1D] dark:text-[#FFFFFF]">
                          {catMeta ? catMeta.name[language] : acct.categoryId}
                        </p>
                        <p className="text-[11px] text-[#6E5242] dark:text-[#D9CBB5]">
                          {catMeta ? catMeta.department[language] : acct.categoryId}
                        </p>
                      </td>
                      <td className="px-3.5 py-3 whitespace-nowrap">
                        <p className="font-semibold text-[#2B1910] dark:text-[#FFFFFF]">
                          {acct.displayName}
                        </p>
                        <p className="text-[11px] text-[#6E5242] dark:text-[#D9CBB5]">
                          {isAr ? acct.jobTitleAr : acct.jobTitleEn}
                        </p>
                      </td>
                      <td className="px-3.5 py-3 whitespace-nowrap">
                        <p dir="ltr" className="font-mono text-[11px] text-[#2B1910] dark:text-[#FFFFFF]">
                          {acct.email}
                        </p>
                        <p dir="ltr" className="font-mono text-[10px] text-[#6E5242] dark:text-[#D9CBB5]">
                          UID: {acct.uid}
                        </p>
                      </td>
                      <td className="px-3.5 py-3 whitespace-nowrap text-[#4F3629] dark:text-[#EDE5D6]">
                        {getDistrictName(acct.centerId, language)}
                      </td>
                      <td className="px-3.5 py-3 whitespace-nowrap tabular-nums">
                        <span className="font-semibold text-[#2B1910] dark:text-[#FFFFFF]">
                          {catReports.length}
                        </span>{' '}
                        <span className="text-[11px] text-[#4A2C1D] dark:text-[#D6C5AA]">
                          ({openCount} {isAr ? 'مفتوح' : 'open'})
                        </span>{' '}
                        <span className="text-[11px] text-[#156B3E] dark:text-[#6AD199]">
                          · {solvedCount} {isAr ? 'محلول' : 'solved'}
                        </span>
                      </td>
                      <td className="px-3.5 py-3 whitespace-nowrap text-end">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <Button
                            variant="accent"
                            size="sm"
                            onClick={() => {
                              enterMockCategoryOfficial(acct.categoryId, 'approved');
                              onOpenDeptConsole?.(acct.categoryId);
                            }}
                          >
                            {isAr ? 'فتح لوحة القطاع' : 'Open Console'}
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              enterMockCategoryOfficial(acct.categoryId, 'pending');
                              onNavigate?.('official-request');
                            }}
                          >
                            {isAr ? 'نموذج الطلب' : 'Request Form'}
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              enterMockCategoryOfficial(acct.categoryId, 'pending');
                              onNavigate?.('pending-approval');
                            }}
                          >
                            {isAr ? 'الانتظار' : 'Pending'}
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
        </div>
      ) : tab === 'reports' ? (
        <AllReportsManager
          language={language}
          reports={allReports}
          actor={actor}
          initialCategoryFilter={reportsInitialCategory}
          needsRoutingSetup={departments.length < 7 || routingRules.filter((r) => r.active).length < 7}
          setupBusy={actionBusy}
          onSetupDepartmentsAndRouting={handleActivateSevenDepartmentsAndRouting}
          onOpenDeptConsole={onOpenDeptConsole}
          initialReportId={initialReportId}
          initialReportTab={initialReportTab}
          onClearInitialReportId={onClearInitialReportId}
        />
      ) : tab === 'queue' ? (
        <div className="space-y-5">
          {/* 7 Official Categories Decomposition Grid */}
          <ScrollReveal variant="scale">
          <Card padding="md" className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-0.5">
                <h2 className="text-sm font-bold text-[#4A2C1D] dark:text-[#FFFFFF]">
                  {isAr
                    ? 'تقسيم المسؤولين حسب القطاعات السبعة الرسمية'
                    : 'Officials Decomposed by 7 Official Categories'}
                </h2>
                <p className="text-xs text-[#4F3629] dark:text-[#EDE5D6]">
                  {isAr
                    ? 'كل مسؤول معتمد يرى فقط بلاغات قطاعه ويرد عليها ويغلقها، بينما ترى الإدارة العليا كل القطاعات فوراً.'
                    : 'Each approved official only sees, chats on, and resolves reports in their assigned category. Super Admins can jump into any category below.'}
                </p>
              </div>
              {(departments.length < 7 || routingRules.filter((r) => r.active).length < 7) && (
                <Button
                  variant="accent"
                  size="sm"
                  disabled={actionBusy}
                  onClick={() => void handleActivateSevenDepartmentsAndRouting()}
                >
                  {isAr ? 'تفعيل القطاعات والتوجيه التلقائي' : 'Activate 7 Depts & Auto-Routing'}
                </Button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
              {OFFICIAL_DEPARTMENT_CATEGORIES.map((cat) => {
                const approvedInCat = requests.filter(
                  (r) => r.status === 'approved' && (r.assignedDepartmentId || r.departmentId) === cat.id
                ).length;
                const pendingInCat = requests.filter(
                  (r) => r.status === 'pending' && r.departmentId === cat.id
                ).length;
                const catReports = allReports.filter(
                  (r) => r.category === cat.id || r.departmentId === cat.id
                );
                const openInCat = catReports.filter(
                  (r) => r.status !== 'resolved' && r.status !== 'rejected'
                ).length;
                const solvedInCat = catReports.filter((r) => r.status === 'resolved').length;
                const isSelected = officialCategoryFilter === cat.id;

                return (
                  <div
                    key={cat.id}
                    className={cn(
                      'rounded-lg border p-3.5 flex flex-col justify-between gap-3 transition-colors',
                      isSelected
                        ? 'border-[#D6C5AA] bg-[#FAF7F2] dark:bg-[#2C1C14]'
                        : 'border-[#D3C4AC] bg-[#FFFFFF] dark:border-[#4D3426] dark:bg-[#1A100B]'
                    )}
                  >
                    <div className="space-y-1">
                      <button
                        type="button"
                        onClick={() =>
                          setOfficialCategoryFilter(isSelected ? 'all' : cat.id)
                        }
                        className="text-start w-full cursor-pointer group"
                      >
                        <p className="text-sm font-bold text-[#4A2C1D] dark:text-[#FFFFFF] group-hover:text-[#7A4E2D] dark:group-hover:text-[#D6C5AA] transition-colors">
                          {cat.name[language]}
                        </p>
                        <p className="text-[11px] text-[#6E5242] dark:text-[#D9CBB5] truncate">
                          {cat.department[language]}
                        </p>
                      </button>

                      <div className="grid grid-cols-2 gap-1.5 pt-2 text-[11px] tabular-nums">
                        <div className="rounded bg-[#FAF7F2] dark:bg-[#291B13] px-2 py-1">
                          <span className="text-[#6E5242] dark:text-[#D9CBB5]">
                            {isAr ? 'معتمد: ' : 'Approved: '}
                          </span>
                          <span className="font-bold text-[#4A2C1D] dark:text-[#FFFFFF]">{approvedInCat}</span>
                        </div>
                        <div className="rounded bg-[#FDF6E8] dark:bg-[#231B0E] px-2 py-1">
                          <span className="text-[#9A5B04] dark:text-[#F4C46A]">
                            {isAr ? 'معلق: ' : 'Pending: '}
                          </span>
                          <span className="font-bold text-[#9A5B04] dark:text-[#F4C46A]">{pendingInCat}</span>
                        </div>
                        <div className="rounded bg-[#EFE7DA] dark:bg-[#2C1C14] px-2 py-1">
                          <span className="text-[#4A2C1D] dark:text-[#E4D7C3]">
                            {isAr ? 'مفتوح: ' : 'Open: '}
                          </span>
                          <span className="font-bold text-[#4A2C1D] dark:text-[#E4D7C3]">{openInCat}</span>
                        </div>
                        <div className="rounded bg-[#EEF8F2] dark:bg-[#10261A] px-2 py-1">
                          <span className="text-[#156B3E] dark:text-[#6AD199]">
                            {isAr ? 'محلول: ' : 'Solved: '}
                          </span>
                          <span className="font-bold text-[#156B3E] dark:text-[#6AD199]">{solvedInCat}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setReportsInitialCategory(cat.id);
                          setTab('reports');
                        }}
                      >
                        {isAr ? `البلاغات (${catReports.length})` : `Reports (${catReports.length})`}
                      </Button>
                      {onOpenDeptConsole && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => onOpenDeptConsole(cat.id)}
                        >
                          {isAr ? 'لوحة القطاع' : 'Console'}
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
          </ScrollReveal>

          {/* Sandbox Test Accounts Card (Super Admin only, in-memory preview) */}
          <ScrollReveal variant="scale" delayMs={50}>
          <Card
            padding="md"
            className="border-[#D6C5AA]/60 bg-[#FAF7F2] dark:bg-[#2C1C14] space-y-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <FlaskConical className="h-4 w-4 text-[#7A4E2D] dark:text-[#D6C5AA]" aria-hidden="true" />
                  <h2 className="text-sm font-bold text-[#4A2C1D] dark:text-[#FFFFFF]">
                    {isAr ? 'حسابات تجريبية للمعاينة (Sandbox)' : 'Test Accounts (Sandbox)'}
                  </h2>
                </div>
                <p className="text-xs text-[#4F3629] dark:text-[#EDE5D6]">
                  {isAr
                    ? 'جرّب رحلة المواطن ورحلة المتقدم الرسمي بأمان دون إضافة كلمات مرور وهمية أو تعديل قاعدة البيانات الحقيقية.'
                    : 'Preview the Citizen and Official Applicant journeys safely without fake passwords or polluting live Firestore data.'}
                </p>
              </div>
              <span className="rounded bg-[#D6C5AA]/25 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#633D21] dark:text-[#D6C5AA]">
                {isAr ? 'للإدارة العليا فقط' : 'SUPER ADMIN ONLY'}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {/* Mock Citizen */}
              <div className="rounded-lg border border-[#D3C4AC] dark:border-[#4D3426] bg-[#FFFFFF] dark:bg-[#1A100B] p-4 flex flex-col justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <UserCheck className="h-4 w-4 text-[#7A4E2D] dark:text-[#D6C5AA]" aria-hidden="true" />
                    <span className="text-sm font-semibold text-[#4A2C1D] dark:text-[#FFFFFF]">
                      {MOCK_TEST_ACCOUNTS.citizen.displayName}
                    </span>
                  </div>
                  <p dir="ltr" className="font-mono text-[11px] text-[#6E5242] dark:text-[#D9CBB5]">
                    {MOCK_TEST_ACCOUNTS.citizen.email} · {MOCK_TEST_ACCOUNTS.citizen.uid}
                  </p>
                  <p className="text-xs text-[#4F3629] dark:text-[#EDE5D6]">
                    {isAr
                      ? 'معاينة بوابة المواطن الكاملة (الصفحة الرئيسية، البلاغات، تقديم بلاغ).'
                      : 'Preview the full Citizen Portal (home, report submission, tracking).'}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="accent"
                    size="sm"
                    onClick={() => {
                      enterTestAccount('citizen');
                      onNavigate?.('citizen');
                    }}
                  >
                    {isAr ? 'تجربة كمواطن' : 'Test as Citizen'}
                  </Button>
                </div>
              </div>

              {/* Mock Official Applicant */}
              <div className="rounded-lg border border-[#D3C4AC] dark:border-[#4D3426] bg-[#FFFFFF] dark:bg-[#1A100B] p-4 flex flex-col justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-[#4A2C1D] dark:text-[#D6C5AA]" aria-hidden="true" />
                    <span className="text-sm font-semibold text-[#4A2C1D] dark:text-[#FFFFFF]">
                      {MOCK_TEST_ACCOUNTS.officialApplicant.displayName}
                    </span>
                  </div>
                  <p dir="ltr" className="font-mono text-[11px] text-[#6E5242] dark:text-[#D9CBB5]">
                    {MOCK_TEST_ACCOUNTS.officialApplicant.email} · {MOCK_TEST_ACCOUNTS.officialApplicant.uid}
                  </p>
                  <p className="text-xs text-[#4F3629] dark:text-[#EDE5D6]">
                    {isAr
                      ? 'اختبر اختيار نوع الحساب ونموذج طلب الاعتماد وشاشة الانتظار ولوحة المسؤول.'
                      : 'Test onboarding, official request form, pending review screen, and approved dept dashboard.'}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      enterTestAccount('official_applicant');
                      onNavigate?.('official-request');
                    }}
                  >
                    {isAr ? 'نموذج الطلب' : 'Test Request Form'}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      enterTestAccount('official_applicant');
                      onNavigate?.('pending-approval');
                    }}
                  >
                    {isAr ? 'شاشة الانتظار' : 'Test Pending View'}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      enterTestAccount('official_applicant');
                      onNavigate?.('department');
                    }}
                  >
                    {isAr ? 'لوحة المسؤول' : 'Test Approved Dept'}
                  </Button>
                </div>
              </div>
            </div>

            {/* Active in-memory mock applicant review row */}
            {mockOfficialRequest && (
              <div className="rounded-lg border border-dashed border-[#D6C5AA] bg-[#FFFFFF] dark:bg-[#1A100B] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-[#4A2C1D] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#FFFFFF] dark:bg-[#D6C5AA] dark:text-[#2B1910]">
                      [TEST]
                    </span>
                    <span className="text-sm font-semibold text-[#2B1910] dark:text-[#FFFFFF]">
                      {mockOfficialRequest.fullName}
                    </span>
                    <StatusBadge
                      status={mapStatusToBadge(mockOfficialRequest.status)}
                      label={statusLabel(mockOfficialRequest.status)}
                    />
                  </div>
                  <p className="text-xs text-[#4F3629] dark:text-[#EDE5D6]">
                    {mockOfficialRequest.jobTitle} · {mockOfficialRequest.email} ·{' '}
                    {isAr ? 'محفوظ في الذاكرة فقط' : 'In-memory demo only'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Button
                    variant="accent"
                    size="sm"
                    onClick={() => {
                      setMockOfficialRequest({
                        ...mockOfficialRequest,
                        status: 'approved',
                        updatedAt: new Date(),
                      });
                      showToast({
                        variant: 'success',
                        title: isAr
                          ? 'تم قبول الطلب التجريبي (في الذاكرة)'
                          : 'Demo request accepted (in-memory)',
                        description: mockOfficialRequest.email,
                      });
                    }}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isAr ? 'قبول (تجريبي)' : 'Accept (Demo)'}</span>
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => {
                      setMockOfficialRequest({
                        ...mockOfficialRequest,
                        status: 'rejected',
                        updatedAt: new Date(),
                      });
                      showToast({
                        variant: 'warning',
                        title: isAr
                          ? 'تم رفض الطلب التجريبي (في الذاكرة)'
                          : 'Demo request denied (in-memory)',
                        description: mockOfficialRequest.email,
                      });
                    }}
                  >
                    <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isAr ? 'رفض (تجريبي)' : 'Deny (Demo)'}</span>
                  </Button>
                </div>
              </div>
            )}
          </Card>
          </ScrollReveal>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1">
              {(['all', 'pending', 'approved', 'rejected', 'suspended'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={cn(
                    'rounded px-2.5 py-1 text-xs font-medium cursor-pointer transition-colors whitespace-nowrap',
                    statusFilter === st
                      ? 'bg-[#4A2C1D] text-[#FFFFFF] dark:bg-[#D6C5AA] dark:text-[#2B1910]'
                      : 'text-[#4F3629] dark:text-[#EDE5D6] hover:bg-[#FAF7F2] dark:hover:bg-[#2C1C14]'
                  )}
                >
                  {st === 'all' ? (isAr ? 'الكل' : 'All') : statusLabel(st)}
                </button>
              ))}
            </div>
            <div className="w-full sm:w-56">
              <Select
                value={officialCategoryFilter}
                onChange={(e) =>
                  setOfficialCategoryFilter(e.target.value as 'all' | IssueCategoryId)
                }
                options={[
                  { value: 'all', label: isAr ? 'كل القطاعات السبعة' : 'All 7 Categories' },
                  ...OFFICIAL_DEPARTMENT_CATEGORIES.map((c) => ({
                    value: c.id,
                    label: c.name[language],
                  })),
                ]}
              />
            </div>
          </div>

          {filteredRequests.length === 0 ? (
            <EmptyState
              icon={ShieldCheck}
              title={isAr ? 'لا توجد طلبات مطابقة حالياً' : 'No matching official requests'}
              description={
                isAr
                  ? 'ستظهر طلبات الحسابات الحكومية هنا فور إرسالها للمراجعة.'
                  : 'Official verification requests will appear here once submitted.'
              }
            />
          ) : (
            <div className="space-y-3">
              {filteredRequests.map((req, idx) => {
                const dept = SAMPLE_CATEGORIES.find((c) => c.id === req.departmentId);
                const center = SOHAG_CENTERS.find((c) => c.id === req.centerId);
                return (
                  <ScrollReveal key={req.uid} variant="scale" delayMs={Math.min(idx, 5) * 40}>
                  <Card
                    padding="md"
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold text-[#2B1910] dark:text-[#FFFFFF]">
                          {req.fullName}
                        </h3>
                        <StatusBadge
                          status={mapStatusToBadge(req.status)}
                          label={statusLabel(req.status)}
                        />
                      </div>
                      <p className="text-xs text-[#4F3629] dark:text-[#EDE5D6]">
                        {req.jobTitle} · {dept ? dept.department[language] : req.departmentId} ·{' '}
                        {req.centerId === 'all_governorate'
                          ? isAr
                            ? 'جميع المراكز'
                            : 'All Governorate'
                          : center
                            ? center.name[language]
                            : req.centerId}
                      </p>
                      <p className="text-xs text-[#6E5242] dark:text-[#D9CBB5] break-all">
                        {req.email} · {req.workPhone}
                      </p>
                    </div>
                    <Button variant="outline" size="sm" onClick={() => openInspector(req)}>
                      {isAr ? 'فحص واتخاذ قرار' : 'Inspect & Review'}
                    </Button>
                  </Card>
                  </ScrollReveal>
                );
              })}
            </div>
          )}
        </div>
      ) : tab === 'unmatched' ? (
        unmatchedReports.length === 0 ? (
          <EmptyState
            icon={MapPinned}
            title={isAr ? 'لا توجد بلاغات بحاجة إلى توجيه يدوي' : 'No unmatched reports awaiting review'}
            description={
              isAr
                ? 'أي بلاغ لا يطابق قواعد التوجيه التلقائي سيظهر هنا بحالة under_review.'
                : 'Any submitted report that does not match an active routing rule lands here with status under_review.'
            }
          />
        ) : (
          <div className="space-y-3">
            {unmatchedReports.map((rep, idx) => (
              <ScrollReveal key={rep.id} variant="scale" delayMs={Math.min(idx, 5) * 40}>
              <Card
                padding="md"
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-[#4A2C1D] dark:text-[#D6C5AA]">
                      {rep.referenceNumber}
                    </span>
                    <StatusBadge status="review" label={isAr ? 'قيد المراجعة' : 'Under Review'} />
                  </div>
                  <h3 className="text-base font-semibold text-[#2B1910] dark:text-[#FFFFFF]">
                    {rep.title}
                  </h3>
                  <p className="text-xs text-[#4F3629] dark:text-[#EDE5D6]">
                    {rep.category} · {getDistrictName(rep.districtId || rep.centerId, language)} ·{' '}
                    {rep.locationText}
                  </p>
                </div>
                <Button
                  variant="accent"
                  size="sm"
                  onClick={() => {
                    setSelectedReport(rep);
                    setRouteTargetDept(rep.category);
                    setRouteNote('');
                  }}
                >
                  {isAr ? 'توجيه لإدارة' : 'Route to Department'}
                </Button>
              </Card>
              </ScrollReveal>
            ))}
          </div>
        )
      ) : tab === 'departments' ? (
        <div className="space-y-5">
          <ScrollReveal variant="scale">
          <Card padding="md" className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#4A2C1D] dark:text-[#FFFFFF]">
                {isAr ? 'إدارة الجهات والإدارات الحكومية' : 'Departments Directory CRUD'}
              </h2>
              <p className="text-xs text-[#6E5242] dark:text-[#D9CBB5]">
                {isAr
                  ? `عدد الجهات المحفوظة: ${departments.length}`
                  : `Saved departments in Firestore: ${departments.length}`}
              </p>
            </div>
            <Button
              variant="accent"
              size="sm"
              disabled={actionBusy}
              onClick={async () => {
                setActionBusy(true);
                try {
                  const n = await seedDefaultDepartments(actor);
                  showToast({ variant: 'success', title: isAr ? `تم حفظ ${n} جهة` : `Seeded ${n} departments` });
                  await loadData();
                } catch {
                  showToast({
                    variant: 'error',
                    title: isAr ? 'تعذر تهيئة الجهات.' : 'Failed to seed departments.',
                  });
                } finally {
                  setActionBusy(false);
                }
              }}
            >
              {isAr ? 'تهيئة الجهات الافتراضية' : 'Seed Default Departments'}
            </Button>
          </Card>
          </ScrollReveal>

          <ScrollReveal variant="scale" delayMs={60}>
          <Card padding="md">
            <form onSubmit={(e) => void handleSaveDepartment(e)} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3 items-end">
              <Input label="ID (slug)" value={deptId} onChange={(e) => setDeptId(e.target.value)} placeholder="roads" required />
              <Input label={isAr ? 'الاسم (إنجليزي)' : 'Name (EN)'} value={deptNameEn} onChange={(e) => setDeptNameEn(e.target.value)} required />
              <Input label={isAr ? 'الاسم (عربي)' : 'Name (AR)'} value={deptNameAr} onChange={(e) => setDeptNameAr(e.target.value)} required />
              <Input label={isAr ? 'SLA (ساعة)' : 'SLA (hrs)'} type="number" min={1} max={720} value={deptSla} onChange={(e) => setDeptSla(e.target.value)} />
              <Button type="submit" variant="primary" size="md" disabled={actionBusy}>
                <Plus className="h-4 w-4" />
                <span>{isAr ? 'حفظ الجهة' : 'Save'}</span>
              </Button>
            </form>
          </Card>
          </ScrollReveal>

          {departments.length === 0 ? (
            <ScrollReveal variant="scale" delayMs={90}>
            <EmptyState
              icon={Building2}
              title={isAr ? 'لا توجد جهات مسجلة بعد' : 'No departments stored in Firestore yet'}
              description={isAr ? 'اضغط "تهيئة الجهات الافتراضية" للبدء.' : 'Seed defaults or add a custom department above.'}
            />
            </ScrollReveal>
          ) : (
            <ScrollReveal variant="tilt" delayMs={100}>
            <div className="divide-y divide-[#E0D5C1] dark:divide-[#3F2A1E] rounded-lg border border-[#D3C4AC] dark:border-[#4D3426] bg-[#FFFFFF] dark:bg-[#21150F]">
              {departments.map((d) => (
                <div key={d.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-semibold text-[#2B1910] dark:text-[#FFFFFF]">
                      {isAr ? d.nameAr : d.nameEn}{' '}
                      <span className="font-mono text-[#6E5242] dark:text-[#D9CBB5]">({d.id})</span>
                    </p>
                    <p className="text-[#6E5242] dark:text-[#D9CBB5]">
                      {isAr ? d.nameEn : d.nameAr} · SLA: {d.slaHours}h
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={actionBusy}
                      onClick={async () => {
                        setActionBusy(true);
                        try {
                          await saveDepartment({ ...d, active: !d.active }, actor);
                          await loadData();
                        } catch {
                          showToast({
                            variant: 'error',
                            title: isAr ? 'تعذر تحديث حالة الجهة.' : 'Failed to update department status.',
                          });
                        } finally {
                          setActionBusy(false);
                        }
                      }}
                    >
                      {d.active ? (isAr ? 'نشط' : 'Active') : isAr ? 'معطل' : 'Disabled'}
                    </Button>
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={async () => {
                        setActionBusy(true);
                        try {
                          await deleteDepartment(d.id, actor);
                          await loadData();
                        } catch {
                          showToast({
                            variant: 'error',
                            title: isAr ? 'تعذر حذف الجهة.' : 'Failed to delete department.',
                          });
                        } finally {
                          setActionBusy(false);
                        }
                      }}
                      className="p-1.5 text-[#B42318] hover:bg-[#FDEEEC] dark:hover:bg-[#2A1514] rounded cursor-pointer"
                      aria-label="Delete department"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            </ScrollReveal>
          )}
        </div>
      ) : tab === 'categories' ? (
        <div className="space-y-5">
          <ScrollReveal variant="scale">
          <Card padding="md" className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#4A2C1D] dark:text-[#FFFFFF]">
                {isAr ? 'إدارة فئات المشكلات' : 'Issue Categories CRUD'}
              </h2>
              <p className="text-xs text-[#6E5242] dark:text-[#D9CBB5]">
                {isAr ? `عدد الفئات المحفوظة: ${categories.length}` : `Saved categories in Firestore: ${categories.length}`}
              </p>
            </div>
            <Button
              variant="accent"
              size="sm"
              disabled={actionBusy}
              onClick={async () => {
                setActionBusy(true);
                try {
                  const n = await seedDefaultCategories(actor);
                  showToast({ variant: 'success', title: isAr ? `تم حفظ ${n} فئة` : `Seeded ${n} categories` });
                  await loadData();
                } catch {
                  showToast({
                    variant: 'error',
                    title: isAr ? 'تعذر تهيئة الفئات.' : 'Failed to seed categories.',
                  });
                } finally {
                  setActionBusy(false);
                }
              }}
            >
              {isAr ? 'تهيئة الفئات الافتراضية' : 'Seed Default Categories'}
            </Button>
          </Card>
          </ScrollReveal>

          <ScrollReveal variant="scale" delayMs={60}>
          <Card padding="md">
            <form onSubmit={(e) => void handleSaveCategory(e)} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 items-end">
              <Input label="ID (slug)" value={catId} onChange={(e) => setCatId(e.target.value)} placeholder="water" required />
              <Input label={isAr ? 'الاسم (إنجليزي)' : 'Name (EN)'} value={catNameEn} onChange={(e) => setCatNameEn(e.target.value)} required />
              <Input label={isAr ? 'الاسم (عربي)' : 'Name (AR)'} value={catNameAr} onChange={(e) => setCatNameAr(e.target.value)} required />
              <Select
                label={isAr ? 'الجهة' : 'Department'}
                value={catDeptId}
                onChange={(e) => setCatDeptId(e.target.value as IssueCategoryId)}
                options={SAMPLE_CATEGORIES.map((c) => ({ value: c.id, label: c.department[language] }))}
              />
              <Input label={isAr ? 'الخطورة (1-5)' : 'Severity (1-5)'} type="number" min={1} max={5} value={catSeverity} onChange={(e) => setCatSeverity(e.target.value)} />
              <Button type="submit" variant="primary" size="md" disabled={actionBusy}>
                <Plus className="h-4 w-4" />
                <span>{isAr ? 'حفظ' : 'Save'}</span>
              </Button>
            </form>
          </Card>
          </ScrollReveal>

          {categories.length === 0 ? (
            <ScrollReveal variant="scale" delayMs={90}>
            <EmptyState
              icon={Tags}
              title={isAr ? 'لا توجد فئات مسجلة بعد' : 'No categories stored in Firestore yet'}
              description={isAr ? 'اضغط "تهيئة الفئات الافتراضية" للبدء.' : 'Seed defaults or add a custom category above.'}
            />
            </ScrollReveal>
          ) : (
            <ScrollReveal variant="tilt" delayMs={100}>
            <div className="divide-y divide-[#E0D5C1] dark:divide-[#3F2A1E] rounded-lg border border-[#D3C4AC] dark:border-[#4D3426] bg-[#FFFFFF] dark:bg-[#21150F]">
              {categories.map((c) => (
                <div key={c.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-semibold text-[#2B1910] dark:text-[#FFFFFF]">
                      {isAr ? c.nameAr : c.nameEn}{' '}
                      <span className="font-mono text-[#6E5242] dark:text-[#D9CBB5]">({c.id})</span>
                    </p>
                    <p className="text-[#6E5242] dark:text-[#D9CBB5]">
                      Dept: {c.departmentId} · Severity: {c.severityWeight}/5
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={actionBusy}
                      onClick={async () => {
                        setActionBusy(true);
                        try {
                          await saveCategory({ ...c, active: !c.active }, actor);
                          await loadData();
                        } catch {
                          showToast({
                            variant: 'error',
                            title: isAr ? 'تعذر تحديث حالة الفئة.' : 'Failed to update category status.',
                          });
                        } finally {
                          setActionBusy(false);
                        }
                      }}
                    >
                      {c.active ? (isAr ? 'نشط' : 'Active') : isAr ? 'معطل' : 'Disabled'}
                    </Button>
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={async () => {
                        setActionBusy(true);
                        try {
                          await deleteCategory(c.id, actor);
                          await loadData();
                        } catch {
                          showToast({
                            variant: 'error',
                            title: isAr ? 'تعذر حذف الفئة.' : 'Failed to delete category.',
                          });
                        } finally {
                          setActionBusy(false);
                        }
                      }}
                      className="p-1.5 text-[#B42318] hover:bg-[#FDEEEC] dark:hover:bg-[#2A1514] rounded cursor-pointer"
                      aria-label="Delete category"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            </ScrollReveal>
          )}
        </div>
      ) : tab === 'geography' ? (
        <div className="space-y-5">
          <ScrollReveal variant="scale">
          <Card padding="md" className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#4A2C1D] dark:text-[#FFFFFF]">
                {isAr ? 'إدارة المراكز والقرى الجغرافية' : 'Geographic Areas CRUD (Sohag Districts & Villages)'}
              </h2>
              <p className="text-xs text-[#6E5242] dark:text-[#D9CBB5]">
                {isAr ? `عدد المراكز: ${geoAreas.length}` : `Loaded districts: ${geoAreas.length}`}
              </p>
            </div>
            <Button variant="accent" size="sm" disabled={actionBusy} onClick={() => void handleSeedGeoAndRules()}>
              {isAr ? 'تهيئة المراكز والقواعد' : 'Seed 12 Districts & Rules'}
            </Button>
          </Card>
          </ScrollReveal>

          <ScrollReveal variant="scale" delayMs={60}>
          <Card padding="md">
            <form onSubmit={(e) => void handleSaveGeoArea(e)} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
                <Input label="District ID" value={geoId} onChange={(e) => setGeoId(e.target.value)} placeholder="sohag" required />
                <Input label={isAr ? 'الاسم (EN)' : 'Name (EN)'} value={geoNameEn} onChange={(e) => setGeoNameEn(e.target.value)} required />
                <Input label={isAr ? 'الاسم (AR)' : 'Name (AR)'} value={geoNameAr} onChange={(e) => setGeoNameAr(e.target.value)} required />
                <Input label="Lat (26.08–26.98)" value={geoLat} onChange={(e) => setGeoLat(e.target.value)} required />
                <Input label="Lng (31.18–32.35)" value={geoLng} onChange={(e) => setGeoLng(e.target.value)} required />
              </div>
              <div className="flex flex-col sm:flex-row gap-3 items-end">
                <div className="flex-1 w-full">
                  <Input
                    label={isAr ? 'القرى (مفصولة بفاصلة)' : 'Villages (comma-separated)'}
                    value={geoVillagesText}
                    onChange={(e) => setGeoVillagesText(e.target.value)}
                    placeholder="Gazerat Shandawil, Bani Hilal, ..."
                  />
                </div>
                <Button type="submit" variant="primary" size="md" disabled={actionBusy}>
                  <Plus className="h-4 w-4" />
                  <span>{isAr ? 'حفظ المركز' : 'Save District'}</span>
                </Button>
              </div>
            </form>
          </Card>
          </ScrollReveal>

          <ScrollReveal variant="tilt" delayMs={100}>
          <div className="divide-y divide-[#E0D5C1] dark:divide-[#3F2A1E] rounded-lg border border-[#D3C4AC] dark:border-[#4D3426] bg-[#FFFFFF] dark:bg-[#21150F]">
            {geoAreas.map((a) => (
              <div key={a.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <p className="font-semibold text-[#2B1910] dark:text-[#FFFFFF]">
                    {isAr ? a.nameAr : a.nameEn} <span className="font-mono text-[#6E5242] dark:text-[#D9CBB5]">({a.id})</span>
                  </p>
                  <p className="text-[#6E5242] dark:text-[#D9CBB5]">
                    {a.lat.toFixed(4)}, {a.lng.toFixed(4)} · {a.villages.length}{' '}
                    {isAr ? 'قرية/وحدة' : 'villages'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={actionBusy}
                    onClick={() => {
                      setGeoId(a.id);
                      setGeoNameEn(a.nameEn);
                      setGeoNameAr(a.nameAr);
                      setGeoLat(String(a.lat));
                      setGeoLng(String(a.lng));
                      setGeoVillagesText(a.villages.map((v) => v.nameEn).join(', '));
                    }}
                  >
                    {isAr ? 'تعديل' : 'Edit'}
                  </Button>
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={async () => {
                      setActionBusy(true);
                      try {
                        await deleteGeographicArea(a.id, actor);
                        await loadData();
                      } catch {
                        showToast({
                          variant: 'error',
                          title: isAr ? 'تعذر حذف المركز.' : 'Failed to delete district.',
                        });
                      } finally {
                        setActionBusy(false);
                      }
                    }}
                    className="p-1.5 text-[#B42318] hover:bg-[#FDEEEC] dark:hover:bg-[#2A1514] rounded cursor-pointer"
                    aria-label="Delete area"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
          </ScrollReveal>
        </div>
      ) : tab === 'routing' ? (
        <div className="space-y-6">
          <ScrollReveal variant="scale">
          <Card padding="md" className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-[#4A2C1D] dark:text-[#FFFFFF]">
                {isAr ? 'قواعد التوجيه التلقائي (الفئة + المنطقة ← الجهة)' : 'Routing Rules CRUD (Category + Area → Department)'}
              </h2>
              <p className="text-xs text-[#4F3629] dark:text-[#EDE5D6]">
                {isAr
                  ? `القواعد النشطة: ${routingRules.filter((r) => r.active).length}`
                  : `Active rules: ${routingRules.filter((r) => r.active).length} (unmatched reports land in Review Queue)`}
              </p>
            </div>
            <Button variant="accent" size="sm" disabled={actionBusy} onClick={() => void handleSeedGeoAndRules()}>
              {isAr ? 'تهيئة القواعد الافتراضية' : 'Seed Areas & Default Rules'}
            </Button>
          </Card>
          </ScrollReveal>

          <ScrollReveal variant="scale" delayMs={60}>
          <Card padding="md">
            <form onSubmit={(e) => void handleAddRule(e)} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <Select
                  label={isAr ? 'القطاع' : 'Category'}
                  value={ruleCategory}
                  onChange={(e) => setRuleCategory(e.target.value as IssueCategoryId)}
                  options={SAMPLE_CATEGORIES.map((c) => ({ value: c.id, label: c.name[language] }))}
                />
                <Select
                  label={isAr ? 'المركز' : 'District'}
                  value={ruleDistrict}
                  onChange={(e) => {
                    setRuleDistrict(e.target.value);
                    setRuleVillage('');
                  }}
                  options={[
                    { value: 'all_governorate', label: isAr ? 'جميع المراكز' : 'All Governorate' },
                    ...SOHAG_GEOGRAPHIC_AREAS.map((a) => ({ value: a.id, label: isAr ? a.nameAr : a.nameEn })),
                  ]}
                />
                <Select
                  label={isAr ? 'القرية (اختياري)' : 'Village (optional)'}
                  value={ruleVillage}
                  onChange={(e) => setRuleVillage(e.target.value)}
                  options={[
                    { value: '', label: isAr ? 'كل قرى المركز' : 'All villages' },
                    ...(selectedDistrictForRule?.villages.map((v) => ({
                      value: v.id,
                      label: isAr ? v.nameAr : v.nameEn,
                    })) ?? []),
                  ]}
                />
                <Select
                  label={isAr ? 'الجهة المستلمة' : 'Target Department'}
                  value={ruleDept}
                  onChange={(e) => setRuleDept(e.target.value as IssueCategoryId)}
                  options={SAMPLE_CATEGORIES.map((c) => ({ value: c.id, label: c.department[language] }))}
                />
                <Input
                  label={isAr ? 'الأولوية' : 'Priority'}
                  type="number"
                  min={1}
                  max={1000}
                  value={rulePriority}
                  onChange={(e) => setRulePriority(e.target.value)}
                />
              </div>
              <div className="flex flex-col sm:flex-row gap-3 items-end">
                <div className="flex-1 w-full">
                  <Input
                    label={isAr ? 'وصف مختصر' : 'Description (optional)'}
                    value={ruleDesc}
                    onChange={(e) => setRuleDesc(e.target.value)}
                    maxLength={300}
                  />
                </div>
                <Button type="submit" variant="primary" size="md" disabled={actionBusy}>
                  <Plus className="h-4 w-4" />
                  <span>{isAr ? 'إضافة القاعدة' : 'Save Rule'}</span>
                </Button>
              </div>
            </form>
          </Card>
          </ScrollReveal>

          {routingRules.length === 0 ? (
            <ScrollReveal variant="scale" delayMs={90}>
            <EmptyState
              icon={GitBranch}
              title={isAr ? 'لا توجد قواعد توجيه محفوظة بعد' : 'No routing rules in Firestore yet'}
              description={isAr ? 'اضغط "تهيئة القواعد الافتراضية" أعلاه.' : 'Click "Seed Areas & Default Rules" above to initialize.'}
            />
            </ScrollReveal>
          ) : (
            <ScrollReveal variant="tilt" delayMs={100}>
            <div className="divide-y divide-[#E0D5C1] dark:divide-[#3F2A1E] rounded-lg border border-[#D3C4AC] dark:border-[#4D3426] bg-[#FFFFFF] dark:bg-[#21150F]">
              {routingRules.map((rule) => (
                <div key={rule.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="space-y-0.5">
                    <p className="font-semibold text-[#2B1910] dark:text-[#FFFFFF]">
                      {rule.category} + {getDistrictName(rule.districtId, language)}
                      {rule.villageId ? ` / ${rule.villageId}` : ''} → {rule.departmentId}
                    </p>
                    <p className="text-[#6E5242] dark:text-[#D9CBB5]">
                      Priority: {rule.priority} · <span className="font-mono">{rule.id}</span>
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={actionBusy}
                      onClick={async () => {
                        setActionBusy(true);
                        try {
                          await saveRoutingRule({ ...rule, active: !rule.active }, actor);
                          await loadData();
                        } catch {
                          showToast({
                            variant: 'error',
                            title: isAr ? 'تعذر تحديث القاعدة.' : 'Failed to update routing rule.',
                          });
                        } finally {
                          setActionBusy(false);
                        }
                      }}
                    >
                      {rule.active ? (isAr ? 'مفعلة' : 'Active') : isAr ? 'معطلة' : 'Disabled'}
                    </Button>
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={async () => {
                        setActionBusy(true);
                        try {
                          await deleteRoutingRule(rule.id, actor);
                          await loadData();
                        } catch {
                          showToast({
                            variant: 'error',
                            title: isAr ? 'تعذر حذف القاعدة.' : 'Failed to delete routing rule.',
                          });
                        } finally {
                          setActionBusy(false);
                        }
                      }}
                      className="p-1.5 text-[#B42318] hover:bg-[#FDEEEC] rounded cursor-pointer"
                      aria-label="Delete rule"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            </ScrollReveal>
          )}
        </div>
      ) : tab === 'analytics' ? (
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <ScrollReveal variant="scale">
            <Card padding="md" className="space-y-3 h-full">
              <h3 className="text-sm font-semibold text-[#4A2C1D] dark:text-[#FFFFFF]">
                {isAr ? 'البلاغات الحية حسب الحالة' : 'Live Reports by Status'}
              </h3>
              {adminStats.byStatus.length === 0 ? (
                <p className="text-xs text-[#6E5242] dark:text-[#D9CBB5]">{isAr ? 'لا توجد بلاغات بعد.' : 'No live reports submitted yet.'}</p>
              ) : (
                adminStats.byStatus.map(([st, count]) => (
                  <div key={st} className="space-y-1 text-xs">
                    <div className="flex justify-between">
                      <span className="font-medium text-[#2B1910] dark:text-[#FFFFFF]">{st}</span>
                      <span className="tabular-nums text-[#6E5242] dark:text-[#D9CBB5]">{count}</span>
                    </div>
                    <div className="h-2 rounded bg-[#E8DFCF] dark:bg-[#2C1C14] overflow-hidden">
                      <div className="h-full bg-[#D6C5AA]" style={{ width: `${(count / Math.max(1, adminStats.totalReports)) * 100}%` }} />
                    </div>
                  </div>
                ))
              )}
            </Card>
            </ScrollReveal>

            <ScrollReveal variant="scale" delayMs={65}>
            <Card padding="md" className="space-y-3 h-full">
              <h3 className="text-sm font-semibold text-[#4A2C1D] dark:text-[#FFFFFF]">
                {isAr ? 'البلاغات الحية حسب الفئة' : 'Live Reports by Category'}
              </h3>
              {adminStats.byCategory.length === 0 ? (
                <p className="text-xs text-[#6E5242] dark:text-[#D9CBB5]">{isAr ? 'لا توجد بلاغات بعد.' : 'No live reports submitted yet.'}</p>
              ) : (
                adminStats.byCategory.map(([cat, count]) => (
                  <div key={cat} className="space-y-1 text-xs">
                    <div className="flex justify-between">
                      <span className="font-medium text-[#2B1910] dark:text-[#FFFFFF]">{cat}</span>
                      <span className="tabular-nums text-[#6E5242] dark:text-[#D9CBB5]">{count}</span>
                    </div>
                    <div className="h-2 rounded bg-[#E8DFCF] dark:bg-[#2C1C14] overflow-hidden">
                      <div className="h-full bg-[#4A2C1D] dark:bg-[#D6C5AA]" style={{ width: `${(count / Math.max(1, adminStats.totalReports)) * 100}%` }} />
                    </div>
                  </div>
                ))
              )}
            </Card>
            </ScrollReveal>

            <ScrollReveal variant="tilt" delayMs={80} className="md:col-span-2">
            <Card padding="md" className="space-y-3">
              <h3 className="text-sm font-semibold text-[#4A2C1D] dark:text-[#FFFFFF]">
                {isAr ? 'البلاغات الحية حسب المركز' : 'Live Reports by District'}
              </h3>
              {adminStats.byDistrict.length === 0 ? (
                <p className="text-xs text-[#6E5242] dark:text-[#D9CBB5]">{isAr ? 'لا توجد بلاغات بعد.' : 'No live reports submitted yet.'}</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {adminStats.byDistrict.map(([dist, count]) => (
                    <div key={dist} className="rounded border border-[#E0D5C1] dark:border-[#3F2A1E] bg-[#FFFFFF] dark:bg-[#1A100B] p-3 flex justify-between text-xs">
                      <span className="font-medium text-[#2B1910] dark:text-[#FFFFFF]">{getDistrictName(dist, language)}</span>
                      <span className="font-bold text-[#4A2C1D] dark:text-[#D6C5AA] tabular-nums">{count}</span>
                    </div>
                  ))}
                </div>
              )}
            </Card>
            </ScrollReveal>
          </div>
        </div>
      ) : (
        /* ---------------- READ-ONLY IMMUTABLE AUDIT LOGS ---------------- */
        <div className="space-y-4">
          <div className="relative max-w-md">
            <Search className="h-4 w-4 text-[#6E5242] dark:text-[#D9CBB5] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={auditFilter}
              onChange={(e) => setAuditFilter(e.target.value)}
              placeholder={isAr ? 'تصفية سجل التدقيق...' : 'Filter audit logs by action, actor, or details...'}
              className="h-10 w-full rounded-md border border-[#D3C4AC] dark:border-[#4D3426] bg-[#FFFFFF] dark:bg-[#1A100B] ps-9 pe-3 text-xs text-[#2B1910] dark:text-[#FFFFFF] focus:outline-none focus:ring-2 focus:ring-[#D6C5AA]/50"
            />
          </div>

          {filteredLogs.length === 0 ? (
            <EmptyState
              icon={ClipboardList}
              title={isAr ? 'سجل التدقيق فارغ' : 'No audit log entries match'}
              description={
                isAr
                  ? 'سيُوثَّق كل قرار اعتماد أو رفض أو تعليق أو تعديل إداري هنا بشكل غير قابل للتعديل.'
                  : 'Every approval, rejection, suspension, and CRUD action is recorded here immutably (read-only).'
              }
            />
          ) : (
            <ScrollReveal variant="tilt">
            <div className="divide-y divide-[#E0D5C1] dark:divide-[#3F2A1E] rounded-lg border border-[#D3C4AC] dark:border-[#4D3426] bg-[#FFFFFF] dark:bg-[#21150F]">
              {filteredLogs.map((log) => (
                <div key={log.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div className="space-y-0.5 min-w-0">
                    <p className="font-semibold text-[#4A2C1D] dark:text-[#FFFFFF] font-mono break-all">{log.action}</p>
                    <p className="text-[#4F3629] dark:text-[#EDE5D6] break-words">{log.details}</p>
                    <p className="text-[#6E5242] dark:text-[#D9CBB5] break-all">
                      {isAr ? 'المنفذ:' : 'Actor:'} {log.actorEmail} → {log.targetEmail || log.targetUid}
                    </p>
                  </div>
                  <span className="text-[#6E5242] dark:text-[#D9CBB5] whitespace-nowrap shrink-0 tabular-nums">
                    {formatTs(log.createdAt, language)}
                  </span>
                </div>
              ))}
            </div>
            </ScrollReveal>
          )}
        </div>
      )}
      </div>

      {/* Official Inspector Modal */}
      <Modal
        open={Boolean(selected)}
        onClose={() => !actionBusy && setSelected(null)}
        title={selected ? `${selected.fullName} — ${selected.jobTitle}` : ''}
        description={selected?.email}
        maxWidth="lg"
        footer={
          selected && (
            <div className="flex flex-wrap items-center justify-end gap-2 w-full">
              {selected.status === 'approved' && (
                <Button variant="danger" size="sm" disabled={actionBusy} onClick={() => void handleSuspend()}>
                  <ShieldAlert className="h-3.5 w-3.5" />
                  <span>{isAr ? 'تعليق الحساب' : 'Suspend'}</span>
                </Button>
              )}
              <Button
                variant="outline"
                size="sm"
                disabled={actionBusy}
                onClick={() => void handleReject()}
                className="text-[#B42318] border-[#EABAB5] dark:text-[#F59C95] dark:border-[#5A2420]"
              >
                <XCircle className="h-3.5 w-3.5" />
                <span>{isAr ? 'رفض' : 'Reject'}</span>
              </Button>
              <Button variant="accent" size="sm" disabled={actionBusy} onClick={() => void handleApprove()}>
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>{isAr ? 'اعتماد وتفعيل الدور' : 'Approve & Assign Role'}</span>
              </Button>
            </div>
          )
        }
      >
        {selected && (
          <div className="space-y-4">
            <div className="rounded-md border border-[#E0D5C1] dark:border-[#3F2A1E] bg-[#FFFFFF] dark:bg-[#1A100B] p-3.5 space-y-2 text-xs">
              <p className="font-semibold text-[#4A2C1D] dark:text-[#FFFFFF]">
                {isAr ? 'سبب الطلب وتفاصيل الوحدة' : 'Justification & unit details'}
              </p>
              <p className="text-[#4F3629] dark:text-[#EDE5D6] leading-relaxed">{selected.justification}</p>
              {isSafeFileUrl(selected.documentUrl) && (
                <StoredFileLink
                  url={selected.documentUrl}
                  fileName={selected.documentName || 'supporting-document'}
                  className="inline-flex items-center gap-1.5 pt-1 font-medium text-[#4A2C1D] dark:text-[#D6C5AA] hover:underline"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>{selected.documentName || (isAr ? 'فتح المستند المرفق' : 'Open supporting document')}</span>
                </StoredFileLink>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Select
                label={isAr ? 'القطاع / الإدارة المعينة' : 'Assigned official category'}
                value={assignDept}
                onChange={(e) => setAssignDept(e.target.value as IssueCategoryId)}
                options={OFFICIAL_DEPARTMENT_CATEGORIES.map((c) => ({
                  value: c.id,
                  label: `${c.name[language]} — ${c.department[language]}`,
                }))}
              />
              <Select
                label={isAr ? 'نطاق المركز' : 'Assigned center'}
                value={assignCenter}
                onChange={(e) => setAssignCenter(e.target.value)}
                options={[
                  { value: 'all_governorate', label: isAr ? 'جميع المراكز' : 'All Governorate' },
                  ...SOHAG_CENTERS.map((c) => ({ value: c.id, label: c.name[language] })),
                ]}
              />
              <Select
                label={isAr ? 'الدور الممنوح' : 'Assigned role'}
                value={assignRole}
                onChange={(e) => setAssignRole(e.target.value as 'department_officer' | 'super_admin')}
                options={[
                  { value: 'department_officer', label: isAr ? 'مسؤول جهة حكومية' : 'Department Official' },
                  { value: 'super_admin', label: isAr ? 'إدارة عليا' : 'Super Admin' },
                ]}
              />
            </div>

            <Textarea
              label={isAr ? 'ملاحظة المراجعة / سبب الرفض أو التعليق' : 'Review note / rejection or suspension reason'}
              value={reviewNote}
              onChange={(e) => setReviewNote(e.target.value)}
              rows={3}
              maxLength={500}
            />
          </div>
        )}
      </Modal>

      {/* Unmatched Report Routing Modal */}
      <Modal
        open={Boolean(selectedReport)}
        onClose={() => !actionBusy && setSelectedReport(null)}
        title={selectedReport ? `${selectedReport.referenceNumber} — ${selectedReport.title}` : ''}
        description={
          selectedReport
            ? `${getDistrictName(selectedReport.districtId || selectedReport.centerId, language)} · ${selectedReport.locationText}`
            : ''
        }
        maxWidth="md"
        footer={
          selectedReport && (
            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setSelectedReport(null)}>
                {isAr ? 'إلغاء' : 'Cancel'}
              </Button>
              <Button variant="accent" size="sm" disabled={actionBusy} onClick={() => void handleManualRoute()}>
                {isAr ? 'تأكيد التوجيه' : 'Assign Department'}
              </Button>
            </div>
          )
        }
      >
        {selectedReport && (
          <div className="space-y-4">
            <p className="text-xs text-[#4F3629] dark:text-[#EDE5D6] leading-relaxed">
              {selectedReport.description}
            </p>
            <Select
              label={isAr ? 'الإدارة المستلمة' : 'Target official department'}
              value={routeTargetDept}
              onChange={(e) => setRouteTargetDept(e.target.value as IssueCategoryId)}
              options={OFFICIAL_DEPARTMENT_CATEGORIES.map((c) => ({
                value: c.id,
                label: `${c.name[language]} — ${c.department[language]}`,
              }))}
            />
            <Textarea
              label={isAr ? 'ملاحظة التوجيه (تُحفظ في status_history)' : 'Routing note (logged in status_history)'}
              value={routeNote}
              onChange={(e) => setRouteNote(e.target.value)}
              rows={3}
              maxLength={500}
            />
          </div>
        )}
      </Modal>
    </div>
  );
}
