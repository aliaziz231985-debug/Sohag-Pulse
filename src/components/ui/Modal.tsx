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
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[#2B1910]/65 backdrop-blur-[2px] animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={onClose}
    >
      <div
        className={cn(
          'w-full max-h-[92dvh] sm:max-h-[88dvh] flex flex-col rounded-t-2xl sm:rounded-lg border border-[#E0D5C1] dark:border-[#4D3426] bg-[#FFFFFF] dark:bg-[#21150F] shadow-xl overflow-hidden animate-modal-in',
          widthMap[maxWidth]
        )}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="shrink-0 border-b border-[#E8DFCF] dark:border-[#3F2A1E] bg-[#4A2C1D] dark:bg-[#2E1A10] px-4 sm:px-6 pt-2.5 sm:pt-4 pb-3.5 sm:pb-4">
          <div className="sm:hidden mx-auto mb-2 h-1 w-10 rounded-full bg-white/30" aria-hidden="true" />
          <div className="flex items-start justify-between gap-3 sm:gap-4">
            <div className="min-w-0">
              <h3
                id={titleId}
                className="text-base font-semibold text-[#FFFFFF]"
              >
                {title}
              </h3>
              {description && (
                <p className="mt-1 text-xs sm:text-sm text-[#F5F0E6]">{description}</p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="inline-flex h-10 w-10 sm:h-8 sm:w-8 items-center justify-center rounded-md text-[#F5F0E6] hover:bg-white/15 hover:text-white transition-colors shrink-0 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-6 py-4 sm:py-5 text-sm text-[#2B1910] dark:text-[#FFFFFF]">
          {children}
        </div>

        {footer && (
          <div className="shrink-0 flex flex-wrap items-center justify-end gap-2.5 border-t border-[#E8DFCF] dark:border-[#3F2A1E] bg-[#F5F0E6] dark:bg-[#1A100B] px-4 sm:px-6 py-3 sm:py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
