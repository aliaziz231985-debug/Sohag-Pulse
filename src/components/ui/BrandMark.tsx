import { useState } from 'react';
import { MEDIA_ASSETS } from '../../assets';
import { cn } from '../../utilities/cn';

interface BrandMarkProps {
  className?: string;
}

export function BrandMark({ className }: BrandMarkProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <svg
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={cn('h-8 w-8 shrink-0 rounded-lg', className)}
        aria-hidden="true"
      >
        <rect
          x="0.75"
          y="0.75"
          width="30.5"
          height="30.5"
          rx="6.5"
          className="fill-[#3A2115] stroke-[#D6C5AA]"
          strokeWidth="1.5"
        />
        <path
          d="M6.5 17.5H11L13.6 10.5L17.4 22L20.4 15.2L22.2 17.5H25.5"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="text-[#D6C5AA]"
        />
        <circle cx="24.2" cy="9.2" r="2" className="fill-[#FFFFFF]" />
      </svg>
    );
  }

  return (
    <img
      src={MEDIA_ASSETS.appIcon}
      alt=""
      aria-hidden="true"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={cn(
        'h-8 w-8 shrink-0 rounded-lg border border-[#D6C5AA]/55 bg-[#3A2115] object-cover shadow-xs',
        className
      )}
    />
  );
}
