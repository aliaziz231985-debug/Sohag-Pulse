import { CheckCircle2, Clock, FileText, Search, XCircle } from 'lucide-react';
import type { IssueStatus } from '../../types';
import { cn } from '../../utilities/cn';

interface StatusBadgeProps {
  status: IssueStatus;
  label: string;
  className?: string;
}

const statusConfig: Record<
  IssueStatus,
  { colorClass: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  submitted: {
    colorClass: 'text-[#4A2C1D] dark:text-[#E5DAC8]',
    Icon: FileText,
  },
  review: {
    colorClass: 'text-[#7A4E2D] dark:text-[#E8C77B]',
    Icon: Search,
  },
  in_progress: {
    colorClass: 'text-[#6A4519] dark:text-[#F0CF97]',
    Icon: Clock,
  },
  resolved: {
    colorClass: 'text-[#156B3E] dark:text-[#6AD199]',
    Icon: CheckCircle2,
  },
  rejected: {
    colorClass: 'text-[#9A251B] dark:text-[#F59C95]',
    Icon: XCircle,
  },
};

export function StatusBadge({ status, label, className }: StatusBadgeProps) {
  const { colorClass, Icon } = statusConfig[status];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0',
        colorClass,
        className
      )}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
