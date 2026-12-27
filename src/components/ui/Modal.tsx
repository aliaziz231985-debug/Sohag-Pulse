import React, { useEffect, useId } from 'react';
import { X } from 'lucide-react';
import { cn } from '../../utilities/cn';

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidth?: 'sm' | 'md' | 'lg';
}

const widthMap = {
  sm: 'max-w-sm',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
};

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  maxWidth = 'md',
}: ModalProps) {
  const titleId = useId();
  useEffect(() => {
    if (!open) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener('keydown', handleKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[#140C08]/75 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={onClose}
    >
      <div
        className={cn(
          'w-full max-h-[92dvh] sm:max-h-[88dvh] flex flex-col rounded-sm border border-[#3A2115] dark:border-[#5E3A28] bg-[#FFFFFF] dark:bg-[#1E130D] overflow-hidden animate-modal-in',
          widthMap[maxWidth]
        )}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="shrink-0 border-b border-[#3A2115] dark:border-[#4D3426] bg-[#23150E] dark:bg-[#140C08] px-4 sm:px-5 py-3.5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 id={titleId} className="text-sm font-semibold text-[#FFFFFF]">
                {title}
              </h3>
              {description && (
                <p className="mt-1 text-xs text-[#E5DAC8]">{description}</p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="inline-flex h-8 w-8 items-center justify-center rounded-sm text-[#E5DAC8] hover:bg-white/10 hover:text-white transition-colors shrink-0 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-5 py-4 text-sm text-[#23150E] dark:text-[#FAF7F2]">
          {children}
        </div>

        {footer && (
          <div className="shrink-0 flex flex-wrap items-center justify-end gap-2 border-t border-[#D4C4AC] dark:border-[#3A271C] bg-[#FAF7F2] dark:bg-[#140C08] px-4 sm:px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
