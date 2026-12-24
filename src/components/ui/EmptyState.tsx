import React from 'react';
import { Inbox } from 'lucide-react';
import { cn } from '../../utilities/cn';

interface EmptyStateProps {
  title: string;
  description: string;
  icon?: React.ComponentType<{ className?: string }>;
  action?: React.ReactNode;
  className?: string;
}

export function EmptyState({
  title,
  description,
  icon: Icon = Inbox,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center rounded-lg border border-dashed border-[#D3C4AC] dark:border-[#4D3426] bg-[#FAF7F2] dark:bg-[#1A100B] px-6 py-12 text-center',
        className
      )}
    >
      <div className="mb-3 inline-flex h-11 w-11 items-center justify-center rounded-md bg-[#4A2C1D] dark:bg-[#2E1A10] text-[#D6C5AA]">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </div>
      <h4 className="text-base font-semibold text-[#2B1910] dark:text-[#FFFFFF]">{title}</h4>
      <p className="mt-1.5 max-w-md text-sm text-[#6E5242] dark:text-[#D9CBB5]">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
