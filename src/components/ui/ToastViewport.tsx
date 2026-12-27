import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useToast } from '../../hooks/useToast';
import type { ToastItem } from '../../types';
import { cn } from '../../utilities/cn';

const variantStyles: Record<
  ToastItem['variant'],
  { border: string; iconColor: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  info: {
    border: 'border-[#3A2115] dark:border-[#D6C5AA]',
    iconColor: 'text-[#3A2115] dark:text-[#D6C5AA]',
    Icon: Info,
  },
  success: {
    border: 'border-[#156B3E] dark:border-[#6AD199]',
    iconColor: 'text-[#156B3E] dark:text-[#6AD199]',
    Icon: CheckCircle2,
  },
  warning: {
    border: 'border-[#9A5B04] dark:border-[#F4C46A]',
    iconColor: 'text-[#9A5B04] dark:text-[#F4C46A]',
    Icon: AlertTriangle,
  },
  error: {
    border: 'border-[#9A251B] dark:border-[#F59C95]',
    iconColor: 'text-[#9A251B] dark:text-[#F59C95]',
    Icon: XCircle,
  },
};

export function ToastViewport() {
  const { toasts, dismissToast } = useToast();
  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-4 end-4 z-[60] flex w-[min(360px,calc(100vw-2rem))] flex-col gap-2 pointer-events-none"
      role="status"
      aria-live="polite"
    >
      {toasts.map((toast) => {
        const { border, iconColor, Icon } = variantStyles[toast.variant];
        return (
          <div
            key={toast.id}
            className={cn(
              'pointer-events-auto flex items-start gap-2.5 rounded-sm border bg-[#FFFFFF] dark:bg-[#1E130D] px-3.5 py-3 animate-toast-in',
              border
            )}
          >
            <Icon className={cn('h-4 w-4 mt-0.5 shrink-0', iconColor)} aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-[#23150E] dark:text-[#FAF7F2]">{toast.title}</p>
              {toast.description && (
                <p className="mt-0.5 text-xs text-[#6E5242] dark:text-[#D9CBB5]">
                  {toast.description}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss"
              className="rounded-sm p-1 text-[#6E5242] hover:bg-[#F7F2EA] dark:hover:bg-[#291B13] hover:text-[#23150E] dark:hover:text-white transition-colors shrink-0 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
