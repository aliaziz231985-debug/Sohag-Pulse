import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import {
  displayRealNotification,
  getBrowserNotificationPermission,
  hasAlreadyNotified,
  isBrowserNotificationsEnabled,
  isInsidePreviewIframe,
  isPermissionPromptDismissed,
  markAsNotified,
  registerNotificationServiceWorker,
  requestBrowserNotificationPermission,
  setBrowserNotificationsEnabled,
  setPermissionPromptDismissed,
  type BrowserNotificationPermissionState,
  type NotificationDeepLinkPayload,
} from '../services/browserNotificationService';
import { markAllNotificationsRead } from '../services/chatService';
import { db } from '../services/firebase';
import {
  markNotificationRead,
  subscribeUserMessages,
  subscribeUserNotifications,
  toMillis,
} from '../services/reportService';
import type {
  AppNotification,
  AppShellRoute,
  AuditLog,
  CivicReport,
  Language,
  LinkedIssue,
  NotificationType,
  OfficialRequest,
  ToastItem,
} from '../types';
import { useAuth } from './useAuth';
import { useToast } from './useToast';

export interface NotifyActionInput {
  type?: NotificationType;
  variant?: ToastItem['variant'];
  titleEn: string;
  titleAr: string;
  bodyEn?: string;
  bodyAr?: string;
  targetRoute?: AppShellRoute;
  targetTab?: string;
  targetReportId?: string;
  targetIssueId?: string;
  sendOsAlert?: boolean;
}

interface NotificationsContextValue {
  notifications: AppNotification[];
  unreadCount: number;
  permission: BrowserNotificationPermissionState;
  enabled: boolean;
  promptDismissed: boolean;
  inIframe: boolean;
  requestingPermission: boolean;
  requestPermission: () => Promise<BrowserNotificationPermissionState>;
  toggleEnabled: () => void;
  dismissPrompt: () => void;
  sendTestNotification: () => Promise<void>;
  notifyAction: (input: NotifyActionInput) => void;
  suppressReportEvent: (reportId: string) => void;
  markRead: (id: string) => Promise<void>;
  markAllRead: () => Promise<void>;
  registerDeepLinkHandler: (handler: (payload: NotificationDeepLinkPayload) => void) => void;
}

interface TrackedReportMeta {
  status: string;
  departmentId: string;
  lastChatAtMs: number;
  linkedIssueId: string;
  proofCount: number;
}

interface TrackedIssueMeta {
  status: string;
  reportCount: number;
}

const NotificationsContext = createContext<NotificationsContextValue | null>(null);

interface NotificationProviderProps {
  language: Language;
  children: React.ReactNode;
}

function formatStatusLabel(status: string, isAr: boolean): string {
  const mapAr: Record<string, string> = {
    submitted: 'مُرسَل',
    under_review: 'قيد المراجعة',
    assigned: 'مُسند',
    in_progress: 'جارٍ التنفيذ',
    resolved: 'تم الحل',
    reopened: 'معاد فتحه',
    rejected: 'مرفوض',
  };
  const mapEn: Record<string, string> = {
    submitted: 'Submitted',
    under_review: 'Under Review',
    assigned: 'Assigned',
    in_progress: 'In Progress',
    resolved: 'Resolved',
    reopened: 'Reopened',
    rejected: 'Rejected',
  };
  return isAr ? mapAr[status] || status : mapEn[status] || status;
}

function formatAuditActionTitle(action: AuditLog['action'], isAr: boolean): string {
  if (isAr) {
    return {
      official_request_approved: 'اعتماد حساب حكومي',
      official_request_rejected: 'رفض طلب حساب حكومي',
      official_request_suspended: 'تعليق حساب حكومي',
      super_admin_bootstrap: 'تهيئة مدير النظام',
      report_manual_routed: 'توجيه/تحديث بلاغ',
      routing_rule_updated: 'تحديث قاعدة توجيه',
      department_updated: 'تحديث قطاع حكومي',
      category_updated: 'تحديث فئة بلاغات',
      geographic_area_updated: 'تحديث مركز جغرافي',
      user_status_updated: 'تحديث حالة مستخدم',
    }[action];
  }
  return {
    official_request_approved: 'Official account approved',
    official_request_rejected: 'Official request rejected',
    official_request_suspended: 'Official account suspended',
    super_admin_bootstrap: 'Super admin initialized',
    report_manual_routed: 'Report routed/updated',
    routing_rule_updated: 'Routing rule updated',
    department_updated: 'Department updated',
    category_updated: 'Category updated',
    geographic_area_updated: 'Geographic area updated',
    user_status_updated: 'User status updated',
  }[action];
}

export function NotificationProvider({ language, children }: NotificationProviderProps) {
  const { firebaseUser, profile, isAdminRecord } = useAuth();
  const { showToast } = useToast();
  const uid = firebaseUser?.uid ?? '';
  const isAr = language === 'ar';
  const isSuperAdmin = Boolean(firebaseUser && (isAdminRecord || profile?.role === 'super_admin'));
  const officerDeptId =
    firebaseUser &&
    profile?.role === 'department_officer' &&
    profile?.status === 'active' &&
    profile?.departmentId
      ? profile.departmentId
      : '';

  const [dbNotifications, setDbNotifications] = useState<AppNotification[]>([]);
  const [liveAlerts, setLiveAlerts] = useState<AppNotification[]>([]);
  const [readLocalIds, setReadLocalIds] = useState<Set<string>>(() => new Set());
  const [permission, setPermission] = useState<BrowserNotificationPermissionState>(() =>
    getBrowserNotificationPermission()
  );
  const [enabled, setEnabled] = useState<boolean>(() => isBrowserNotificationsEnabled());
  const [promptDismissed, setPromptDismissed] = useState<boolean>(() =>
    isPermissionPromptDismissed()
  );
  const [requestingPermission, setRequestingPermission] = useState(false);
  const inIframe = useMemo(() => isInsidePreviewIframe(), []);

  const deepLinkRef = useRef<((payload: NotificationDeepLinkPayload) => void) | null>(null);
  const languageRef = useRef<Language>(language);
  const enabledRef = useRef<boolean>(enabled);
  const permissionRef = useRef<BrowserNotificationPermissionState>(permission);

  const initializedUidRef = useRef<string | null>(null);
  const seenDbIdsRef = useRef<Set<string>>(new Set());

  const seenReportInitRef = useRef<string | null>(null);
  const reportMetaRef = useRef<Map<string, TrackedReportMeta>>(new Map());
  const suppressedReportsRef = useRef<Map<string, number>>(new Map());

  const seenReqInitRef = useRef<string | null>(null);
  const reqMetaRef = useRef<Map<string, number>>(new Map());

  const seenIssueInitRef = useRef<string | null>(null);
  const issueMetaRef = useRef<Map<string, TrackedIssueMeta>>(new Map());

  const seenMsgInitRef = useRef<string | null>(null);
  const seenMsgIdsRef = useRef<Set<string>>(new Set());

  const seenAuditInitRef = useRef<string | null>(null);
  const seenAuditIdsRef = useRef<Set<string>>(new Set());

  languageRef.current = language;
  enabledRef.current = enabled;
  permissionRef.current = permission;

  const registerDeepLinkHandler = useCallback(
    (handler: (payload: NotificationDeepLinkPayload) => void) => {
      deepLinkRef.current = handler;
    },
    []
  );

  const suppressReportEvent = useCallback((reportId: string) => {
    suppressedReportsRef.current.set(reportId, Date.now() + 8000);
  }, []);

  const isReportSuppressed = useCallback((reportId: string) => {
    const until = suppressedReportsRef.current.get(reportId);
    if (!until) return false;
    if (Date.now() > until) {
      suppressedReportsRef.current.delete(reportId);
      return false;
    }
    return true;
  }, []);

  const pushLiveAlert = useCallback((alert: AppNotification) => {
    setLiveAlerts((prev) => {
      if (prev.some((item) => item.id === alert.id)) return prev;
      return [alert, ...prev].slice(0, 40);
    });
  }, []);

  const deliverAlert = useCallback(
    (
      n: AppNotification,
      opts?: { variant?: ToastItem['variant']; modalTab?: 'details' | 'chat'; skipOs?: boolean }
    ) => {
      const lang = languageRef.current;
      const title = lang === 'ar' ? n.titleAr : n.titleEn;
      const body = lang === 'ar' ? n.bodyAr : n.bodyEn;
      const modalTab =
        opts?.modalTab ?? (n.type === 'new_message' && n.targetReportId ? 'chat' : undefined);
      const payload: NotificationDeepLinkPayload = {
        route: n.targetRoute,
        tab: n.targetTab,
        reportId: n.targetReportId,
        issueId: n.targetIssueId,
        modalTab,
      };

      // Always show an immediate in-app toast so alerts are visible even if OS popups are silenced
      showToast({
        variant: opts?.variant ?? (n.type === 'report_resolved' ? 'success' : 'info'),
        title,
        description: body || undefined,
      });

      if (!opts?.skipOs && permissionRef.current === 'granted' && enabledRef.current) {
        void displayRealNotification({
          id: n.id,
          title,
          body,
          language: lang,
          data: payload,
          onClick: (p) => deepLinkRef.current?.(p),
        });
      }
    },
    [showToast]
  );

  const notifyAction = useCallback(
    (input: NotifyActionInput) => {
      const id = `live-action-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const alert: AppNotification = {
        id,
        userId: uid || 'local',
        type: input.type ?? 'system',
        titleEn: input.titleEn.slice(0, 140),
        titleAr: input.titleAr.slice(0, 140),
        bodyEn: (input.bodyEn ?? '').slice(0, 500),
        bodyAr: (input.bodyAr ?? '').slice(0, 500),
        targetRoute: input.targetRoute,
        targetTab: input.targetTab,
        targetReportId: input.targetReportId,
        targetIssueId: input.targetIssueId,
        read: false,
        createdAt: new Date(),
      };
      pushLiveAlert(alert);
      deliverAlert(alert, {
        variant: input.variant ?? 'success',
        skipOs: input.sendOsAlert === false,
      });
    },
    [uid, pushLiveAlert, deliverAlert]
  );

  // Register SW if user already granted permission & sync permission changes on focus
  useEffect(() => {
    const syncPermission = () => {
      const next = getBrowserNotificationPermission();
      setPermission(next);
      if (next === 'granted') {
        void registerNotificationServiceWorker();
      }
    };

    syncPermission();
    window.addEventListener('focus', syncPermission);
    document.addEventListener('visibilitychange', syncPermission);
    return () => {
      window.removeEventListener('focus', syncPermission);
      document.removeEventListener('visibilitychange', syncPermission);
    };
  }, []);

  // Listen for clicks on Service Worker OS notifications to deep-link inside the app
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const onMessage = (event: MessageEvent) => {
      const data = event.data as {
        type?: string;
        payload?: NotificationDeepLinkPayload;
      } | null;
      if (data?.type === 'SOHAG_PULSE_NOTIFICATION_CLICK' && data.payload) {
        deepLinkRef.current?.(data.payload);
      }
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', onMessage);
    };
  }, []);

  // 1. Personal Firestore notifications listener (citizens, applicants, staff)
  useEffect(() => {
    if (!uid) {
      setDbNotifications([]);
      setLiveAlerts([]);
      setReadLocalIds(new Set());
      initializedUidRef.current = null;
      seenDbIdsRef.current = new Set();
      return;
    }

    initializedUidRef.current = null;
    seenDbIdsRef.current = new Set();

    const unsub = subscribeUserNotifications(
      uid,
      (items) => {
        setDbNotifications(items);

        // First snapshot records historical items silently (no spam on load)
        if (initializedUidRef.current !== uid) {
          initializedUidRef.current = uid;
          seenDbIdsRef.current = new Set(items.map((n) => n.id));
          return;
        }

        for (const item of items) {
          if (!seenDbIdsRef.current.has(item.id)) {
            seenDbIdsRef.current.add(item.id);
            if (!item.read && !hasAlreadyNotified(item.id)) {
              markAsNotified(item.id);
              deliverAlert(item);
            }
          }
        }
      },
      () => undefined
    );

    return unsub;
  }, [uid, deliverAlert]);

  // 2. Real-time report lifecycle & chat alerts (Super Admin & active Department Officers)
  useEffect(() => {
    if (!uid || (!isSuperAdmin && !officerDeptId)) {
      seenReportInitRef.current = null;
      reportMetaRef.current = new Map();
      return;
    }

    const scopeKey = isSuperAdmin ? `admin:${uid}` : `dept:${officerDeptId}`;
    seenReportInitRef.current = null;
    reportMetaRef.current = new Map();

    const q = isSuperAdmin
      ? query(collection(db, 'reports'), orderBy('updatedAt', 'desc'), limit(100))
      : query(
          collection(db, 'reports'),
          where('departmentId', '==', officerDeptId),
          limit(150)
        );

    return onSnapshot(
      q,
      (snap) => {
        const docs = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<CivicReport, 'id'>),
        }));

        if (seenReportInitRef.current !== scopeKey) {
          seenReportInitRef.current = scopeKey;
          const nextMap = new Map<string, TrackedReportMeta>();
          for (const rep of docs) {
            nextMap.set(rep.id, {
              status: rep.status,
              departmentId: rep.departmentId,
              lastChatAtMs: toMillis(rep.lastChatAt),
              linkedIssueId: rep.linkedIssueId ?? '',
              proofCount: Array.isArray(rep.proofPhotoUrls) ? rep.proofPhotoUrls.length : 0,
            });
          }
          reportMetaRef.current = nextMap;
          return;
        }

        const route: AppShellRoute = isSuperAdmin ? 'admin' : 'department';
        const targetTab = isSuperAdmin ? 'reports' : 'incoming';

        for (const rep of docs) {
          const nextMeta: TrackedReportMeta = {
            status: rep.status,
            departmentId: rep.departmentId,
            lastChatAtMs: toMillis(rep.lastChatAt),
            linkedIssueId: rep.linkedIssueId ?? '',
            proofCount: Array.isArray(rep.proofPhotoUrls) ? rep.proofPhotoUrls.length : 0,
          };
          const prev = reportMetaRef.current.get(rep.id);
          reportMetaRef.current.set(rep.id, nextMeta);

          // A. Brand-new report arrived (or routed into this officer's department)
          if (!prev) {
            const alertId = `live-report-${rep.id}`;
            if (hasAlreadyNotified(alertId)) continue;
            markAsNotified(alertId);

            const alert: AppNotification = {
              id: alertId,
              userId: uid,
              type: 'report_update',
              titleEn: `New report ${rep.referenceNumber}`,
              titleAr: `بلاغ جديد ${rep.referenceNumber}`,
              bodyEn: rep.title,
              bodyAr: rep.title,
              targetRoute: route,
              targetTab,
              targetReportId: rep.id,
              read: false,
              createdAt: rep.createdAt || new Date(),
            };
            pushLiveAlert(alert);
            deliverAlert(alert, { modalTab: 'details' });
            continue;
          }

          // B. New private chat message on this report (from anyone else — citizen, officer, or admin)
          if (
            nextMeta.lastChatAtMs > prev.lastChatAtMs &&
            rep.lastChatSenderId &&
            rep.lastChatSenderId !== uid
          ) {
            const alertId = `live-chat-${rep.id}-${nextMeta.lastChatAtMs}`;
            if (!hasAlreadyNotified(alertId)) {
              markAsNotified(alertId);
              const sender = rep.lastChatSenderName || (rep.lastChatSenderRole === 'citizen' ? 'Citizen' : 'Staff');
              const preview = rep.lastChatPreview || 'New message';
              const alert: AppNotification = {
                id: alertId,
                userId: uid,
                type: 'new_message',
                titleEn: `New chat message · ${rep.referenceNumber}`,
                titleAr: `رسالة محادثة جديدة · ${rep.referenceNumber}`,
                bodyEn: `${sender}: ${preview}`.slice(0, 200),
                bodyAr: `${sender}: ${preview}`.slice(0, 200),
                targetRoute: route,
                targetTab,
                targetReportId: rep.id,
                read: false,
                createdAt: rep.lastChatAt || new Date(),
              };
              pushLiveAlert(alert);
              deliverAlert(alert, { modalTab: 'chat' });
            }
          }

          // Skip self-triggered report updates
          if (isReportSuppressed(rep.id)) continue;

          // C. Status changed
          if (nextMeta.status !== prev.status) {
            const alertId = `live-status-${rep.id}-${nextMeta.status}-${toMillis(rep.updatedAt) || Date.now()}`;
            if (!hasAlreadyNotified(alertId)) {
              markAsNotified(alertId);
              const alert: AppNotification = {
                id: alertId,
                userId: uid,
                type: nextMeta.status === 'resolved' ? 'report_resolved' : 'status_change',
                titleEn:
                  nextMeta.status === 'resolved'
                    ? `Report ${rep.referenceNumber} resolved`
                    : `${rep.referenceNumber} → ${formatStatusLabel(nextMeta.status, false)}`,
                titleAr:
                  nextMeta.status === 'resolved'
                    ? `تم حل البلاغ ${rep.referenceNumber}`
                    : `${rep.referenceNumber} ← ${formatStatusLabel(nextMeta.status, true)}`,
                bodyEn: rep.resolutionNote || rep.rejectionReason || rep.title,
                bodyAr: rep.resolutionNote || rep.rejectionReason || rep.title,
                targetRoute: route,
                targetTab: nextMeta.status === 'resolved' && !isSuperAdmin ? 'resolved' : targetTab,
                targetReportId: rep.id,
                read: false,
                createdAt: rep.updatedAt || new Date(),
              };
              pushLiveAlert(alert);
              deliverAlert(alert, { modalTab: 'details' });
            }
          }

          // D. Department reassigned
          if (nextMeta.departmentId !== prev.departmentId) {
            const alertId = `live-dept-${rep.id}-${nextMeta.departmentId}-${toMillis(rep.updatedAt) || Date.now()}`;
            if (!hasAlreadyNotified(alertId)) {
              markAsNotified(alertId);
              const alert: AppNotification = {
                id: alertId,
                userId: uid,
                type: 'report_update',
                titleEn: `Report ${rep.referenceNumber} reassigned`,
                titleAr: `إعادة توجيه البلاغ ${rep.referenceNumber}`,
                bodyEn: `Assigned to ${nextMeta.departmentId}`,
                bodyAr: `تم التوجيه إلى قطاع ${nextMeta.departmentId}`,
                targetRoute: route,
                targetTab,
                targetReportId: rep.id,
                read: false,
                createdAt: rep.updatedAt || new Date(),
              };
              pushLiveAlert(alert);
              deliverAlert(alert, { modalTab: 'details' });
            }
          }

          // E. Proof photos uploaded
          if (nextMeta.proofCount > prev.proofCount) {
            const alertId = `live-proof-${rep.id}-${nextMeta.proofCount}`;
            if (!hasAlreadyNotified(alertId)) {
              markAsNotified(alertId);
              const alert: AppNotification = {
                id: alertId,
                userId: uid,
                type: 'department_update',
                titleEn: `Proof photo added · ${rep.referenceNumber}`,
                titleAr: `تم إرفاق صورة إثبات · ${rep.referenceNumber}`,
                bodyEn: rep.title,
                bodyAr: rep.title,
                targetRoute: route,
                targetTab,
                targetReportId: rep.id,
                read: false,
                createdAt: rep.updatedAt || new Date(),
              };
              pushLiveAlert(alert);
              deliverAlert(alert, { modalTab: 'details' });
            }
          }

          // F. Linked to a shared issue
          if (nextMeta.linkedIssueId && nextMeta.linkedIssueId !== prev.linkedIssueId) {
            const alertId = `live-link-${rep.id}-${nextMeta.linkedIssueId}`;
            if (!hasAlreadyNotified(alertId)) {
              markAsNotified(alertId);
              const alert: AppNotification = {
                id: alertId,
                userId: uid,
                type: 'department_update',
                titleEn: `Report ${rep.referenceNumber} linked to issue`,
                titleAr: `تم ربط البلاغ ${rep.referenceNumber} بقضية مشتركة`,
                bodyEn: rep.title,
                bodyAr: rep.title,
                targetRoute: route,
                targetTab,
                targetReportId: rep.id,
                targetIssueId: nextMeta.linkedIssueId,
                read: false,
                createdAt: rep.updatedAt || new Date(),
              };
              pushLiveAlert(alert);
              deliverAlert(alert, { modalTab: 'details' });
            }
          }
        }
      },
      () => undefined
    );
  }, [uid, isSuperAdmin, officerDeptId, pushLiveAlert, deliverAlert, isReportSuppressed]);

  // 3. Real-time pending Official Account request alerts (Super Admin only — new & resubmitted)
  useEffect(() => {
    if (!uid || !isSuperAdmin) {
      seenReqInitRef.current = null;
      reqMetaRef.current = new Map();
      return;
    }

    seenReqInitRef.current = null;
    reqMetaRef.current = new Map();

    const q = query(
      collection(db, 'official_requests'),
      where('status', '==', 'pending'),
      limit(25)
    );

    return onSnapshot(
      q,
      (snap) => {
        const docs = snap.docs.map((d) => ({
          ...(d.data() as OfficialRequest),
          uid: d.id,
        }));

        if (seenReqInitRef.current !== uid) {
          seenReqInitRef.current = uid;
          const nextMap = new Map<string, number>();
          for (const req of docs) {
            nextMap.set(req.uid, toMillis(req.updatedAt));
          }
          reqMetaRef.current = nextMap;
          return;
        }

        for (const req of docs) {
          const updatedMs = toMillis(req.updatedAt) || Date.now();
          const prevMs = reqMetaRef.current.get(req.uid);
          if (prevMs === undefined || updatedMs > prevMs) {
            reqMetaRef.current.set(req.uid, updatedMs);
            const alertId = `live-req-${req.uid}-${updatedMs}`;
            if (hasAlreadyNotified(alertId)) continue;
            markAsNotified(alertId);

            const isResubmit = prevMs !== undefined;
            const alert: AppNotification = {
              id: alertId,
              userId: uid,
              type: 'system',
              titleEn: isResubmit ? 'Official request resubmitted' : 'New official account request',
              titleAr: isResubmit ? 'إعادة إرسال طلب حساب حكومي' : 'طلب حساب حكومي جديد',
              bodyEn: `${req.fullName} — ${req.jobTitle}`,
              bodyAr: `${req.fullName} — ${req.jobTitle}`,
              targetRoute: 'admin',
              targetTab: 'queue',
              read: false,
              createdAt: req.updatedAt || new Date(),
            };
            pushLiveAlert(alert);
            deliverAlert(alert);
          }
        }
      },
      () => undefined
    );
  }, [uid, isSuperAdmin, pushLiveAlert, deliverAlert]);

  // 4. Real-time shared issues alerts (Super Admin & active Department Officers)
  useEffect(() => {
    if (!uid || (!isSuperAdmin && !officerDeptId)) {
      seenIssueInitRef.current = null;
      issueMetaRef.current = new Map();
      return;
    }

    const scopeKey = isSuperAdmin ? `admin:${uid}` : `dept:${officerDeptId}`;
    seenIssueInitRef.current = null;
    issueMetaRef.current = new Map();

    const q = isSuperAdmin
      ? query(collection(db, 'issues'), orderBy('updatedAt', 'desc'), limit(50))
      : query(
          collection(db, 'issues'),
          where('departmentId', '==', officerDeptId),
          limit(80)
        );

    return onSnapshot(
      q,
      (snap) => {
        const docs = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<LinkedIssue, 'id'>),
        }));

        if (seenIssueInitRef.current !== scopeKey) {
          seenIssueInitRef.current = scopeKey;
          const nextMap = new Map<string, TrackedIssueMeta>();
          for (const iss of docs) {
            nextMap.set(iss.id, {
              status: iss.status,
              reportCount: iss.report_count ?? 1,
            });
          }
          issueMetaRef.current = nextMap;
          return;
        }

        const route: AppShellRoute = isSuperAdmin ? 'admin' : 'department';
        const targetTab = isSuperAdmin ? 'reports' : 'priority';

        for (const iss of docs) {
          const nextMeta: TrackedIssueMeta = {
            status: iss.status,
            reportCount: iss.report_count ?? 1,
          };
          const prev = issueMetaRef.current.get(iss.id);
          issueMetaRef.current.set(iss.id, nextMeta);

          if (!prev) {
            const alertId = `live-issue-${iss.id}`;
            if (!hasAlreadyNotified(alertId)) {
              markAsNotified(alertId);
              const alert: AppNotification = {
                id: alertId,
                userId: uid,
                type: 'department_update',
                titleEn: `New shared issue ${iss.code}`,
                titleAr: `قضية مشتركة جديدة ${iss.code}`,
                bodyEn: iss.title,
                bodyAr: iss.title,
                targetRoute: route,
                targetTab,
                targetIssueId: iss.id,
                read: false,
                createdAt: iss.createdAt || new Date(),
              };
              pushLiveAlert(alert);
              deliverAlert(alert);
            }
            continue;
          }

          if (nextMeta.status !== prev.status) {
            const alertId = `live-issue-status-${iss.id}-${nextMeta.status}-${toMillis(iss.updatedAt) || Date.now()}`;
            if (!hasAlreadyNotified(alertId)) {
              markAsNotified(alertId);
              const alert: AppNotification = {
                id: alertId,
                userId: uid,
                type: nextMeta.status === 'resolved' ? 'report_resolved' : 'status_change',
                titleEn: `Issue ${iss.code} → ${formatStatusLabel(nextMeta.status, false)}`,
                titleAr: `القضية ${iss.code} ← ${formatStatusLabel(nextMeta.status, true)}`,
                bodyEn: iss.title,
                bodyAr: iss.title,
                targetRoute: route,
                targetTab,
                targetIssueId: iss.id,
                read: false,
                createdAt: iss.updatedAt || new Date(),
              };
              pushLiveAlert(alert);
              deliverAlert(alert);
            }
          } else if (nextMeta.reportCount > prev.reportCount) {
            const alertId = `live-issue-count-${iss.id}-${nextMeta.reportCount}`;
            if (!hasAlreadyNotified(alertId)) {
              markAsNotified(alertId);
              const alert: AppNotification = {
                id: alertId,
                userId: uid,
                type: 'department_update',
                titleEn: `Issue ${iss.code} now has ${nextMeta.reportCount} reports`,
                titleAr: `وصلت القضية ${iss.code} إلى ${nextMeta.reportCount} بلاغات`,
                bodyEn: iss.title,
                bodyAr: iss.title,
                targetRoute: route,
                targetTab,
                targetIssueId: iss.id,
                read: false,
                createdAt: iss.updatedAt || new Date(),
              };
              pushLiveAlert(alert);
              deliverAlert(alert);
            }
          }
        }
      },
      () => undefined
    );
  }, [uid, isSuperAdmin, officerDeptId, pushLiveAlert, deliverAlert]);

  // 5. Real-time direct inbox messages listener (all signed-in users)
  useEffect(() => {
    if (!uid) {
      seenMsgInitRef.current = null;
      seenMsgIdsRef.current = new Set();
      return;
    }

    seenMsgInitRef.current = null;
    seenMsgIdsRef.current = new Set();

    return subscribeUserMessages(
      uid,
      (items) => {
        if (seenMsgInitRef.current !== uid) {
          seenMsgInitRef.current = uid;
          seenMsgIdsRef.current = new Set(items.map((m) => m.id));
          return;
        }

        for (const msg of items) {
          if (!seenMsgIdsRef.current.has(msg.id)) {
            seenMsgIdsRef.current.add(msg.id);
            if (!msg.read) {
              const alertId = `live-dm-${msg.id}`;
              if (!hasAlreadyNotified(alertId)) {
                markAsNotified(alertId);
                const alert: AppNotification = {
                  id: alertId,
                  userId: uid,
                  type: 'new_message',
                  titleEn: `Message from ${msg.senderName}`,
                  titleAr: `رسالة من ${msg.senderName}`,
                  bodyEn: msg.subject || msg.body.slice(0, 160),
                  bodyAr: msg.subject || msg.body.slice(0, 160),
                  targetRoute: isSuperAdmin ? 'admin' : officerDeptId ? 'department' : 'citizen',
                  targetTab: !isSuperAdmin && !officerDeptId ? 'profile' : undefined,
                  targetReportId: msg.reportId,
                  read: false,
                  createdAt: msg.createdAt || new Date(),
                };
                pushLiveAlert(alert);
                deliverAlert(alert);
              }
            }
          }
        }
      },
      () => undefined
    );
  }, [uid, isSuperAdmin, officerDeptId, pushLiveAlert, deliverAlert]);

  // 6. Real-time administrative audit log alerts (Super Admin only — actions by other admins)
  useEffect(() => {
    if (!uid || !isSuperAdmin) {
      seenAuditInitRef.current = null;
      seenAuditIdsRef.current = new Set();
      return;
    }

    seenAuditInitRef.current = null;
    seenAuditIdsRef.current = new Set();

    const q = query(
      collection(db, 'audit_logs'),
      orderBy('createdAt', 'desc'),
      limit(20)
    );

    return onSnapshot(
      q,
      (snap) => {
        const docs = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<AuditLog, 'id'>),
        }));

        if (seenAuditInitRef.current !== uid) {
          seenAuditInitRef.current = uid;
          seenAuditIdsRef.current = new Set(docs.map((l) => l.id));
          return;
        }

        for (const log of docs) {
          if (!seenAuditIdsRef.current.has(log.id)) {
            seenAuditIdsRef.current.add(log.id);
            if (log.actorUid === uid) continue;
            const alertId = `live-audit-${log.id}`;
            if (hasAlreadyNotified(alertId)) continue;
            markAsNotified(alertId);

            const alert: AppNotification = {
              id: alertId,
              userId: uid,
              type: 'system',
              titleEn: formatAuditActionTitle(log.action, false),
              titleAr: formatAuditActionTitle(log.action, true),
              bodyEn: `${log.actorEmail}: ${log.details}`.slice(0, 200),
              bodyAr: `${log.actorEmail}: ${log.details}`.slice(0, 200),
              targetRoute: 'admin',
              targetTab: 'audit',
              read: false,
              createdAt: log.createdAt || new Date(),
            };
            pushLiveAlert(alert);
            deliverAlert(alert);
          }
        }
      },
      () => undefined
    );
  }, [uid, isSuperAdmin, pushLiveAlert, deliverAlert]);

  const notifications = useMemo(() => {
    const merged = [
      ...liveAlerts.map((n) => ({
        ...n,
        read: n.read || readLocalIds.has(n.id),
      })),
      ...dbNotifications,
    ];
    merged.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
    return merged.slice(0, 80);
  }, [liveAlerts, dbNotifications, readLocalIds]);

  const requestPermission = useCallback(async () => {
    setRequestingPermission(true);
    try {
      const next = await requestBrowserNotificationPermission();
      setPermission(next);

      if (next === 'granted') {
        setEnabled(true);
        setPromptDismissed(true);
        const title = isAr
          ? 'نبض سوهاج — تم تفعيل الإشعارات'
          : 'Sohag Pulse — Notifications Enabled';
        const body = isAr
          ? 'ستصلك الآن إشعارات فورية لكل رسائل المحادثة وتحديثات البلاغات والقرارات المهمة.'
          : 'You will now receive instant alerts for chat messages, report updates, and important actions.';
        const result = await displayRealNotification({
          id: `welcome-${Date.now()}`,
          title,
          body,
          language,
        });
        showToast({
          variant: 'success',
          title:
            result === 'shown'
              ? isAr
                ? 'تم تفعيل الإشعارات الحقيقية بنجاح'
                : 'Real notifications enabled'
              : isAr
                ? 'تم منح الإذن — الإشعارات الفورية داخل التطبيق نشطة الآن'
                : 'Permission granted — live in-app alerts are active',
          description:
            result !== 'shown' && inIframe
              ? isAr
                ? 'افتح التطبيق في علامة تبويب منفصلة لعرض إشعارات النظام خارج المتصفح.'
                : 'Open the app in a separate tab to show OS pop-ups outside the preview frame.'
              : undefined,
        });
      } else if (next === 'denied') {
        setPromptDismissed(true);
        setPermissionPromptDismissed(true);
        showToast({
          variant: 'warning',
          title: isAr
            ? 'المتصفح منع إذن إشعارات النظام'
            : 'Browser blocked system notification permission',
          description: inIframe
            ? isAr
              ? 'النافذة المضمنة تمنع الإشعارات — افتح التطبيق في تبويب منفصل لتفعيلها. التنبيهات الفورية داخل التطبيق ما زالت تعمل.'
              : 'Embedded preview frames restrict pop-ups — open in a new tab to enable them. In-app alerts still work.'
            : isAr
              ? 'يمكنك السماح بها من إعدادات الموقع في المتصفح.'
              : 'Allow notifications in your browser site settings.',
        });
      } else if (next === 'unsupported') {
        showToast({
          variant: 'info',
          title: isAr
            ? 'إشعارات النظام غير مدعومة في هذا المتصفح'
            : 'System notifications are not supported here',
          description: isAr
            ? 'ستستمر الإشعارات الفورية داخل التطبيق.'
            : 'In-app real-time alerts remain active.',
        });
      }

      return next;
    } finally {
      setRequestingPermission(false);
    }
  }, [isAr, language, inIframe, showToast]);

  const toggleEnabled = useCallback(() => {
    setEnabled((prev) => {
      const next = !prev;
      setBrowserNotificationsEnabled(next);
      return next;
    });
  }, []);

  const dismissPrompt = useCallback(() => {
    setPromptDismissed(true);
    setPermissionPromptDismissed(true);
  }, []);

  const sendTestNotification = useCallback(async () => {
    const title = isAr ? 'نبض سوهاج — إشعار تجريبي' : 'Sohag Pulse — Test Notification';
    const body = isAr
      ? 'إشعارات المحادثة والبلاغات والعمليات تعمل بنجاح الآن.'
      : 'Chat, report, and action notifications are working now.';

    showToast({ variant: 'success', title, description: body });

    let currentPerm = permission;
    if (currentPerm !== 'granted') {
      currentPerm = await requestPermission();
      if (currentPerm !== 'granted') return;
    }

    const result = await displayRealNotification({
      id: `test-${Date.now()}`,
      title,
      body,
      language,
    });
    if (result !== 'shown') {
      showToast({
        variant: 'info',
        title: isAr
          ? 'ظهر التنبيه داخل التطبيق (إشعار النظام مقيد في هذه النافذة)'
          : 'In-app alert shown (OS pop-up restricted in this frame)',
        description: isAr
          ? 'افتح التطبيق في علامة تبويب مستقلة أو بعد النشر لرؤية إشعار النظام.'
          : 'Open the app in a standalone tab or after publishing to see OS pop-ups.',
      });
    }
  }, [isAr, language, permission, requestPermission, showToast]);

  const markRead = useCallback(async (id: string) => {
    if (id.startsWith('live-')) {
      setReadLocalIds((prev) => {
        const next = new Set(prev);
        next.add(id);
        return next;
      });
      return;
    }
    await markNotificationRead(id);
  }, []);

  const markAllRead = useCallback(async () => {
    const liveIds = liveAlerts.filter((n) => !readLocalIds.has(n.id)).map((n) => n.id);
    if (liveIds.length > 0) {
      setReadLocalIds((prev) => {
        const next = new Set(prev);
        for (const id of liveIds) next.add(id);
        return next;
      });
    }
    const dbUnreadIds = dbNotifications.filter((n) => !n.read).map((n) => n.id);
    if (dbUnreadIds.length > 0) {
      await markAllNotificationsRead(dbUnreadIds);
    }
  }, [liveAlerts, readLocalIds, dbNotifications]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const value = useMemo<NotificationsContextValue>(
    () => ({
      notifications,
      unreadCount,
      permission,
      enabled,
      promptDismissed,
      inIframe,
      requestingPermission,
      requestPermission,
      toggleEnabled,
      dismissPrompt,
      sendTestNotification,
      notifyAction,
      suppressReportEvent,
      markRead,
      markAllRead,
      registerDeepLinkHandler,
    }),
    [
      notifications,
      unreadCount,
      permission,
      enabled,
      promptDismissed,
      inIframe,
      requestingPermission,
      requestPermission,
      toggleEnabled,
      dismissPrompt,
      sendTestNotification,
      notifyAction,
      suppressReportEvent,
      markRead,
      markAllRead,
      registerDeepLinkHandler,
    ]
  );

  return (
    <NotificationsContext.Provider value={value}>
      {children}
    </NotificationsContext.Provider>
  );
}

export function useNotifications(): NotificationsContextValue {
  const ctx = useContext(NotificationsContext);
  if (!ctx) {
    throw new Error('useNotifications must be used within NotificationProvider');
  }
  return ctx;
}
