import type { IssueStatus } from '../../types';
import { cn } from '../../utilities/cn';

interface StatusBadgeProps {
  status: IssueStatus;
  label: string;
  className?: string;
}

const statusConfig: Record<IssueStatus, string> = {
  submitted: 'text-[#3A2115] border-[#C2AE8E] bg-[#FAF7F2] dark:text-[#E5DAC8] dark:border-[#4D3426] dark:bg-[#291B13]',
  review: 'text-[#7A4E2D] border-[#C2AE8E] bg-[#FDF6E8] dark:text-[#E8C77B] dark:border-[#6B482F] dark:bg-[#2A2112]',
  in_progress: 'text-[#6A4519] border-[#C2AE8E] bg-[#FEF3E6] dark:text-[#F0CF97] dark:border-[#6B482F] dark:bg-[#332210]',
  resolved: 'text-[#156B3E] border-[#156B3E]/40 bg-[#EEF8F2] dark:text-[#6AD199] dark:border-[#156B3E]/50 dark:bg-[#10261A]',
  rejected: 'text-[#9A251B] border-[#EABAB5] bg-[#FDEEEC] dark:text-[#F59C95] dark:border-[#6B2A26] dark:bg-[#2A1514]',
};

export function StatusBadge({ status, label, className }: StatusBadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-sm border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide whitespace-nowrap shrink-0',
        statusConfig[status],
        className
      )}
    >
      {label}
    </span>
  );
}
