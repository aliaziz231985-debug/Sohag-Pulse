import React from 'react';
import { cn } from '../../utilities/cn';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  padding?: 'none' | 'sm' | 'md' | 'lg';
  interactive?: boolean;
}

const paddingMap = {
  none: '',
  sm: 'p-3.5 sm:p-4',
  md: 'p-4 sm:p-5',
  lg: 'p-4 sm:p-6',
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
        'rounded-sm border border-[#D4C4AC] dark:border-[#3A271C] bg-[#FFFFFF] dark:bg-[#1E130D] text-[#23150E] dark:text-[#FAF7F2]',
        paddingMap[padding],
        interactive &&
          'transition-colors duration-100 hover:border-[#3A2115] dark:hover:border-[#D6C5AA] hover:bg-[#FAF7F2] dark:hover:bg-[#271911]',
        className
      )}
      {...props}
    />
  );
}
