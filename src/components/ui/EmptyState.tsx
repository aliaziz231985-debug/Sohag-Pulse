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
        'flex flex-col items-center justify-center rounded-sm border border-[#C2AE8E] dark:border-[#3A271C] bg-[#FAF7F2] dark:bg-[#1A100B] px-6 py-10 text-center',
        className
      )}
    >
      <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-sm bg-[#23150E] dark:bg-[#2E1A10] text-[#E5DAC8]">
        <Icon className="h-4 w-4" aria-hidden="true" />
      </div>
      <h4 className="text-sm font-semibold text-[#23150E] dark:text-[#FAF7F2]">{title}</h4>
      <p className="mt-1 max-w-md text-xs text-[#6E5242] dark:text-[#D9CBB5]">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
