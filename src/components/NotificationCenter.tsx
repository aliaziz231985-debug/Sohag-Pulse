import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  BellOff,
  BellRing,
  Building2,
  CheckCheck,
  CheckCircle2,
  FileText,
  MessageSquare,
  Send,
  ShieldAlert,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useNotifications } from '../hooks/useNotifications';
import { toMillis } from '../services/reportService';
import type { AppNotification, AppShellRoute, Language, NotificationType } from '../types';
import { cn } from '../utilities/cn';

interface NotificationCenterProps {
  language: Language;
  onDeepLink?: (payload: {
    route?: AppShellRoute;
    tab?: string;
    reportId?: string;
    issueId?: string;
    modalTab?: 'details' | 'chat';
  }) => void;
}

function formatWhen(value: unknown, language: Language): string {
  const ms = toMillis(value);
  if (!ms) return language === 'ar' ? 'الآن' : 'Now';
  const diffMin = Math.floor((Date.now() - ms) / 60000);
  if (diffMin < 1) return language === 'ar' ? 'الآن' : 'Now';
  if (diffMin < 60) return language === 'ar' ? `منذ ${diffMin} د` : `${diffMin}m`;
  if (diffMin < 1440) {
    const hrs = Math.floor(diffMin / 60);
    return language === 'ar' ? `منذ ${hrs} س` : `${hrs}h`;
  }
  return new Date(ms).toLocaleDateString(language === 'ar' ? 'ar-EG' : 'en-US', {
    month: 'short',
    day: 'numeric',
  });
}

function renderNotifIcon(type: NotificationType) {
  switch (type) {
    case 'new_message':
      return <MessageSquare className="h-3.5 w-3.5 text-[#4A2C1D] dark:text-[#D6C5AA]" />;
    case 'report_resolved':
      return <CheckCircle2 className="h-3.5 w-3.5 text-[#156B3E] dark:text-[#6AD199]" />;
    case 'department_update':
      return <Building2 className="h-3.5 w-3.5 text-[#7A4E2D] dark:text-[#E4D7C3]" />;
    case 'official_approved':
      return <CheckCircle2 className="h-3.5 w-3.5 text-[#156B3E] dark:text-[#6AD199]" />;
    case 'official_rejected':
    case 'official_suspended':
      return <ShieldAlert className="h-3.5 w-3.5 text-[#9A251B] dark:text-[#F59C95]" />;
    case 'status_change':
    case 'report_update':
      return <FileText className="h-3.5 w-3.5 text-[#4A2C1D] dark:text-[#D6C5AA]" />;
    default:
      return <Bell className="h-3.5 w-3.5 text-[#6E5242] dark:text-[#C0B099]" />;
  }
}

function notifTypeLabel(type: NotificationType, isAr: boolean): string {
  if (isAr) {
    return {
      new_message: 'محادثة',
      report_resolved: 'تم الحل',
      status_change: 'تحديث حالة',
      department_update: 'القطاع',
      report_update: 'بلاغ',
      official_approved: 'اعتماد',
      official_rejected: 'رفض',
      official_suspended: 'تعليق',
      system: 'النظام',
    }[type];
  }
  return {
    new_message: 'Chat',
    report_resolved: 'Resolved',
    status_change: 'Status',
    department_update: 'Dept',
    report_update: 'Report',
    official_approved: 'Approved',
    official_rejected: 'Rejected',
    official_suspended: 'Suspended',
    system: 'System',
  }[type];
}

export function NotificationCenter({ language, onDeepLink }: NotificationCenterProps) {
  const isAr = language === 'ar';
  const { firebaseUser } = useAuth();
  const uid = firebaseUser?.uid ?? '';
  const {
    notifications: items,
    unreadCount,
    permission,
    enabled,
    inIframe,
    requestingPermission,
    requestPermission,
    toggleEnabled,
    sendTestNotification,
    markRead,
    markAllRead,
  } = useNotifications();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (!uid) return null;

  const handleItemClick = (n: AppNotification) => {
    if (!n.read) void markRead(n.id);
    setOpen(false);
    if (onDeepLink && (n.targetRoute || n.targetReportId || n.targetIssueId)) {
      onDeepLink({
        route: n.targetRoute,
        tab: n.targetTab,
        reportId: n.targetReportId,
        issueId: n.targetIssueId,
        modalTab: n.type === 'new_message' && n.targetReportId ? 'chat' : 'details',
      });
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={isAr ? 'الإشعارات' : 'Notifications'}
        aria-expanded={open}
        className="relative inline-flex h-10 w-10 sm:h-9 sm:w-9 items-center justify-center rounded-md text-[#FFFFFF] hover:bg-white/15 transition-colors cursor-pointer"
      >
        <Bell className="h-4 w-4" aria-hidden="true" />
        {unreadCount > 0 && (
          <span className="absolute top-0.5 end-0.5 sm:-top-0.5 sm:-end-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#D6C5AA] px-1 text-[10px] font-bold text-[#2B1910] tabular-nums">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed sm:absolute end-3 sm:end-0 top-14 sm:top-11 z-50 w-[min(calc(100vw-1.5rem),380px)] rounded-lg border border-[#E0D5C1] dark:border-[#3F2A1E] bg-[#FFFFFF] dark:bg-[#21150F] text-[#2B1910] dark:text-[#FFFFFF] shadow-xl overflow-hidden animate-dropdown-in">
          <div className="flex items-center justify-between gap-2 border-b border-[#E8DFCF] dark:border-[#3F2A1E] bg-[#F5F0E6] dark:bg-[#1A100B] px-3.5 py-2.5">
            <span className="text-xs font-semibold text-[#4A2C1D] dark:text-[#FFFFFF]">
              {isAr ? 'الإشعارات' : 'Notifications'}
              {unreadCount > 0 && (
                <span className="ms-1.5 text-[11px] font-normal text-[#6E5242] dark:text-[#C0B099]">
                  ({unreadCount})
                </span>
              )}
            </span>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void markAllRead()}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#4A2C1D] dark:text-[#D6C5AA] hover:underline cursor-pointer"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                <span>{isAr ? 'قراءة الكل' : 'Mark all read'}</span>
              </button>
            )}
          </div>

          {/* Real Browser Notification Permission Controls */}
          <div className="border-b border-[#EDE5D6] dark:border-[#3F2A1E] bg-[#FAF7F2] dark:bg-[#1A100B]/70 px-3.5 py-2.5">
            {permission === 'default' && (
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-start gap-2 min-w-0">
                  <BellRing className="h-4 w-4 shrink-0 text-[#4A2C1D] dark:text-[#D6C5AA] mt-0.5" />
                  <p className="text-[11px] leading-snug text-[#4F3629] dark:text-[#EDE5D6]">
                    {isAr
                      ? 'فعّل إشعارات المتصفح لاستلام تنبيهات المحادثة والبلاغات فور وصولها.'
                      : 'Enable browser alerts for instant chat, report, and action notifications.'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={requestingPermission}
                  onClick={() => void requestPermission()}
                  className="shrink-0 rounded-md bg-[#4A2C1D] dark:bg-[#D6C5AA] px-2.5 py-1.5 text-[11px] font-semibold text-[#FFFFFF] dark:text-[#2B1910] hover:opacity-90 disabled:opacity-60 cursor-pointer"
                >
                  {requestingPermission
                    ? isAr
                      ? 'جارٍ...'
                      : '...'
                    : isAr
                      ? 'تفعيل'
                      : 'Enable'}
                </button>
              </div>
            )}

            {permission === 'granted' && (
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={toggleEnabled}
                  className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#2B1910] dark:text-[#F5F0E6] hover:text-[#4A2C1D] dark:hover:text-[#D6C5AA] cursor-pointer"
                >
                  {enabled ? (
                    <Bell className="h-3.5 w-3.5 text-[#156B3E] dark:text-[#6AD199]" />
                  ) : (
                    <BellOff className="h-3.5 w-3.5 text-[#6E5242] dark:text-[#C0B099]" />
                  )}
                  <span>
                    {enabled
                      ? isAr
                        ? 'إشعارات الجهاز مفعّلة'
                        : 'Device alerts on'
                      : isAr
                        ? 'إشعارات الجهاز متوقفة'
                        : 'Device alerts paused'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void sendTestNotification()}
                  className="inline-flex items-center gap-1 rounded border border-[#D3C4AC] dark:border-[#4D3426] bg-[#FFFFFF] dark:bg-[#21150F] px-2 py-1 text-[10px] font-semibold text-[#4A2C1D] dark:text-[#D6C5AA] hover:border-[#4A2C1D] dark:hover:border-[#D6C5AA] cursor-pointer"
                >
                  <Send className="h-3 w-3" />
                  <span>{isAr ? 'تجربة' : 'Send test'}</span>
                </button>
              </div>
            )}

            {permission === 'denied' && (
              <p className="text-[11px] leading-snug text-[#6E5242] dark:text-[#C0B099]">
                {inIframe
                  ? isAr
                    ? 'إشعارات النظام مقيدة داخل المعاينة المضمنة. افتح التطبيق في تبويب منفصل لتفعيلها — التنبيهات الفورية داخل التطبيق نشطة.'
                    : 'System pop-ups are restricted inside the embedded preview. Open in a standalone tab to allow them — in-app alerts are active.'
                  : isAr
                    ? 'إشعارات المتصفح محظورة. يمكنك السماح بها من إعدادات الموقع في المتصفح.'
                    : 'Browser alerts are blocked. Allow them in your browser site settings to receive push alerts.'}
              </p>
            )}

            {permission === 'unsupported' && (
              <p className="text-[11px] leading-snug text-[#6E5242] dark:text-[#C0B099]">
                {isAr
                  ? 'إشعارات النظام غير مدعومة في هذا المتصفح — الإشعارات الفورية داخل التطبيق نشطة.'
                  : 'System alerts are unavailable here — in-app real-time alerts remain active.'}
              </p>
            )}

            {permission !== 'granted' && (
              <div className="pt-2 flex justify-end">
                <button
                  type="button"
                  onClick={() => void sendTestNotification()}
                  className="inline-flex items-center gap-1 rounded border border-[#D3C4AC] dark:border-[#4D3426] bg-[#FFFFFF] dark:bg-[#21150F] px-2 py-1 text-[10px] font-semibold text-[#4A2C1D] dark:text-[#D6C5AA] hover:border-[#4A2C1D] dark:hover:border-[#D6C5AA] cursor-pointer"
                >
                  <Send className="h-3 w-3" />
                  <span>{isAr ? 'إرسال تنبيه تجريبي' : 'Send test alert'}</span>
                </button>
              </div>
            )}
          </div>

          <div className="max-h-96 overflow-y-auto divide-y divide-[#EDE5D6] dark:divide-[#3F2A1E]">
            {items.length === 0 ? (
              <p className="px-4 py-8 text-center text-xs text-[#6E5242] dark:text-[#C0B099]">
                {isAr ? 'لا توجد إشعارات حالياً.' : 'No notifications yet.'}
              </p>
            ) : (
              items.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => handleItemClick(n)}
                  className={cn(
                    'w-full text-start px-3.5 py-3 text-xs transition-colors hover:bg-[#FAF7F2] dark:hover:bg-[#2C1C14] cursor-pointer flex items-start gap-2.5',
                    !n.read && 'bg-[#F5F0E6]/75 dark:bg-[#2C1C14]'
                  )}
                >
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#EDE5D6] dark:bg-[#1A100B] border border-[#DFD2BC] dark:border-[#3F2A1E]">
                    {renderNotifIcon(n.type)}
                  </span>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-semibold text-[#2B1910] dark:text-[#FFFFFF] leading-snug">
                        {isAr ? n.titleAr : n.titleEn}
                      </span>
                      <span className="text-[10px] text-[#6E5242] dark:text-[#C0B099] shrink-0 flex items-center gap-1">
                        {!n.read && (
                          <span
                            className="inline-block h-1.5 w-1.5 rounded-full bg-[#4A2C1D] dark:bg-[#D6C5AA]"
                            aria-hidden="true"
                          />
                        )}
                        {formatWhen(n.createdAt, language)}
                      </span>
                    </div>
                    {(isAr ? n.bodyAr : n.bodyEn) && (
                      <p className="text-[#4F3629] dark:text-[#D9CBB5] line-clamp-2">
                        {isAr ? n.bodyAr : n.bodyEn}
                      </p>
                    )}
                    <span className="inline-block pt-0.5 text-[10px] font-medium text-[#7A4E2D] dark:text-[#D6C5AA]">
                      {notifTypeLabel(n.type, isAr)}
                    </span>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
