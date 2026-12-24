import { cn } from '../../utilities/cn';

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'animate-pulse rounded-md bg-[#E8DFCF] dark:bg-[#2C1C14]',
        className
      )}
    />
  );
}

export function SkeletonTableRows({ rows = 4 }: { rows?: number }) {
  return (
    <div
      aria-busy="true"
      className="rounded-lg border border-[#E5DAC8] dark:border-[#3A271C] bg-[#FAF7F2] dark:bg-[#1E130D] divide-y divide-[#E5DAC8] dark:divide-[#3A271C]"
    >
      <div className="flex items-center gap-4 px-4 py-3 bg-[#F2ECE0] dark:bg-[#180F0A]">
        <Skeleton className="h-3.5 w-20" />
        <Skeleton className="h-3.5 w-48 max-w-full" />
        <Skeleton className="h-3.5 w-24 ms-auto hidden sm:block" />
        <Skeleton className="h-3.5 w-20" />
      </div>
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="flex items-center gap-4 px-4 py-4">
          <Skeleton className="h-4 w-16 shrink-0" />
          <Skeleton className="h-4 w-56 max-w-full" />
          <Skeleton className="h-4 w-24 ms-auto hidden sm:block" />
          <Skeleton className="h-5 w-20 rounded shrink-0" />
        </div>
      ))}
    </div>
  );
}

/**
 * Full-area route skeleton shown strictly while lazy-loaded route bundles resolve.
 */
export function SkeletonPageShell() {
  return (
    <div
      aria-busy="true"
      className="mx-auto w-full max-w-6xl px-4 sm:px-6 py-8 sm:py-10 space-y-6"
    >
      <div className="space-y-2.5">
        <Skeleton className="h-7 w-52 max-w-[70%]" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, idx) => (
          <div
            key={idx}
            className="rounded-lg border border-[#E5DAC8] dark:border-[#3A271C] bg-[#FAF7F2] dark:bg-[#1E130D] p-4 space-y-2.5"
          >
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-7 w-16" />
          </div>
        ))}
      </div>
      <SkeletonTableRows rows={4} />
    </div>
  );
}

/**
 * Bubble skeleton for private report chat threads while fetching messages.
 */
export function SkeletonChatList({ count = 3 }: { count?: number }) {
  return (
    <div aria-busy="true" className="space-y-3 py-2">
      {Array.from({ length: count }).map((_, idx) => {
        const alignEnd = idx % 2 === 1;
        return (
          <div
            key={idx}
            className={cn(
              'flex flex-col gap-1.5 max-w-[78%]',
              alignEnd ? 'ms-auto items-end' : 'me-auto items-start'
            )}
          >
            <Skeleton className="h-2.5 w-16" />
            <Skeleton
              className={cn(
                'h-11 rounded-lg',
                alignEnd ? 'w-48 sm:w-56' : 'w-56 sm:w-64'
              )}
            />
          </div>
        );
      })}
    </div>
  );
}

/**
 * Feed/timeline skeleton for public issue updates and report status history.
 */
export function SkeletonFeedList({
  rows = 3,
  compact = false,
}: {
  rows?: number;
  compact?: boolean;
}) {
  return (
    <div aria-busy="true" className="space-y-2.5">
      {Array.from({ length: rows }).map((_, idx) => (
        <div
          key={idx}
          className={cn(
            'rounded-md border border-[#E5DAC8] dark:border-[#3A271C] bg-[#FFFFFF] dark:bg-[#150D09] space-y-2',
            compact ? 'px-4 py-3' : 'p-3.5'
          )}
        >
          <div className="flex items-center justify-between gap-3">
            <Skeleton className="h-3.5 w-36 max-w-[60%]" />
            <Skeleton className="h-3 w-20 shrink-0" />
          </div>
          <Skeleton className="h-3.5 w-full" />
          {!compact && <Skeleton className="h-3.5 w-3/4" />}
        </div>
      ))}
    </div>
  );
}
