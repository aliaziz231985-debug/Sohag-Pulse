import { BellRing, X } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useNotifications } from '../hooks/useNotifications';
import type { AppShellRoute, Language } from '../types';
import { Button } from './ui';

interface NotificationPermissionPromptProps {
  language: Language;
  route: AppShellRoute;
}

const PROMPT_ROUTES: ReadonlySet<AppShellRoute> = new Set([
  'citizen',
  'department',
  'admin',
  'pending-approval',
  'onboarding',
]);

export function NotificationPermissionPrompt({
  language,
  route,
}: NotificationPermissionPromptProps) {
  const isAr = language === 'ar';
  const { firebaseUser } = useAuth();
  const {
    permission,
    promptDismissed,
    requestingPermission,
    requestPermission,
    dismissPrompt,
  } = useNotifications();

  if (
    !firebaseUser ||
    !PROMPT_ROUTES.has(route) ||
    permission !== 'default' ||
    promptDismissed
  ) {
    return null;
  }

  return (
    <div
      role="region"
      aria-label={isAr ? 'تفعيل الإشعارات' : 'Enable notifications'}
      className="fixed bottom-20 sm:bottom-5 start-4 z-40 w-[min(calc(100vw-2rem),340px)] rounded-lg border border-[#D6C5AA] dark:border-[#4D3426] bg-[#FFFFFF] dark:bg-[#21150F] p-3.5 shadow-xl"
    >
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-[#F5F0E6] dark:bg-[#2C1C14] text-[#4A2C1D] dark:text-[#D6C5AA]">
          <BellRing className="h-4 w-4" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs font-semibold text-[#2B1910] dark:text-[#FFFFFF]">
              {isAr ? 'تفعيل الإشعارات الفورية' : 'Enable real-time notifications'}
            </p>
            <button
              type="button"
              onClick={dismissPrompt}
              aria-label={isAr ? 'إغلاق' : 'Dismiss'}
              className="rounded p-0.5 text-[#6E5242] hover:bg-[#F5F0E6] dark:text-[#C0B099] dark:hover:bg-[#2C1C14] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
          <p className="text-[11px] leading-relaxed text-[#4F3629] dark:text-[#D9CBB5]">
            {isAr
              ? 'اسمح بإشعارات المتصفح ليصلك تنبيه فوري عند تحديث بلاغاتك أو استلام رسائل جديدة.'
              : 'Allow browser notifications to get instant alerts when your reports update or new messages arrive.'}
          </p>
          <div className="flex items-center gap-2">
            <Button
              variant="primary"
              size="sm"
              disabled={requestingPermission}
              onClick={() => void requestPermission()}
            >
              {requestingPermission
                ? isAr
                  ? 'جارٍ الطلب...'
                  : 'Requesting...'
                : isAr
                  ? 'السماح بالإشعارات'
                  : 'Allow notifications'}
            </Button>
            <Button variant="ghost" size="sm" onClick={dismissPrompt}>
              {isAr ? 'لاحقاً' : 'Not now'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
