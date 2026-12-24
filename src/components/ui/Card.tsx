import React from 'react';
import { cn } from '../../utilities/cn';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  padding?: 'none' | 'sm' | 'md' | 'lg';
  interactive?: boolean;
}

const paddingMap = {
  none: '',
  sm: 'p-4 sm:p-5',
  md: 'p-5 sm:p-6',
  lg: 'p-6 sm:p-8',
};

export function Card({
  className,
  padding = 'md',
  interactive = false,
  ...props
}: CardProps) {
  return (
    <div
      className={cn(
        'rounded-xl border border-[#E5DAC8] dark:border-[#3A271C] bg-[#FAF7F2] dark:bg-[#1E130D] text-[#23150E] dark:text-[#FAF7F2]',
        paddingMap[padding],
        interactive &&
          'transition-colors duration-150 hover:border-[#C2AE8E] dark:hover:border-[#D6C5AA]/65 hover:bg-[#F3ECE0] dark:hover:bg-[#271911]',
        className
      )}
      {...props}
    />
  );
}
