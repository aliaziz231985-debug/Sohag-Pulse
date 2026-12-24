import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useToast } from '../../hooks/useToast';
import type { ToastItem } from '../../types';
import { cn } from '../../utilities/cn';

const variantStyles: Record<
  ToastItem['variant'],
  { border: string; iconColor: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  info: {
    border: 'border-[#4A2C1D]/40 dark:border-[#7A4E2D]',
    iconColor: 'text-[#4A2C1D] dark:text-[#E4D7C3]',
    Icon: Info,
  },
  success: {
    border: 'border-[#D6C5AA] dark:border-[#D6C5AA]/70',
    iconColor: 'text-[#7A4E2D] dark:text-[#D6C5AA]',
    Icon: CheckCircle2,
  },
  warning: {
    border: 'border-[#C2AE8E] dark:border-[#6B482F]',
    iconColor: 'text-[#9A5B04] dark:text-[#F4C46A]',
    Icon: AlertTriangle,
  },
  error: {
    border: 'border-[#EABAB5] dark:border-[#5A2420]',
    iconColor: 'text-[#B42318] dark:text-[#F59C95]',
    Icon: XCircle,
  },
};

export function ToastViewport() {
  const { toasts, dismissToast } = useToast();
  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-4 end-4 z-[60] flex w-[min(360px,calc(100vw-2rem))] flex-col gap-2.5 pointer-events-none"
      role="status"
      aria-live="polite"
    >
      {toasts.map((toast) => {
        const { border, iconColor, Icon } = variantStyles[toast.variant];
        return (
          <div
            key={toast.id}
            className={cn(
              'pointer-events-auto flex items-start gap-3 rounded-lg border bg-[#FFFFFF] dark:bg-[#21150F] p-3.5 shadow-lg animate-toast-in',
              border
            )}
          >
            <Icon className={cn('h-4 w-4 mt-0.5 shrink-0', iconColor)} aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-[#2B1910] dark:text-[#FFFFFF]">{toast.title}</p>
              {toast.description && (
                <p className="mt-0.5 text-xs text-[#6E5242] dark:text-[#D9CBB5]">
                  {toast.description}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
              className="rounded p-1 text-[#6E5242] hover:bg-[#F5F0E6] dark:hover:bg-[#2C1C14] hover:text-[#2B1910] dark:hover:text-white transition-colors shrink-0 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
