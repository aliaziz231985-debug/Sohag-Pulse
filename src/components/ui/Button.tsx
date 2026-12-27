import React from 'react';
import { cn } from '../../utilities/cn';

export type ButtonVariant = 'primary' | 'secondary' | 'accent' | 'outline' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
}

const variantStyles: Record<ButtonVariant, string> = {
  primary:
    'bg-[#23150E] text-[#FFFFFF] hover:bg-[#3A2115] active:bg-[#140C08] dark:bg-[#E5DAC8] dark:text-[#140C08] dark:hover:bg-[#FFFFFF] border border-[#23150E] dark:border-[#E5DAC8]',
  secondary:
    'bg-[#F7F2EA] text-[#23150E] hover:bg-[#E5DAC8] dark:bg-[#291B13] dark:text-[#FAF7F2] dark:hover:bg-[#38251B] border border-[#C2AE8E] dark:border-[#4D3426]',
  accent:
    'bg-[#D6C5AA] text-[#23150E] hover:bg-[#C2AE8E] active:bg-[#B09B7A] font-semibold border border-[#B09B7A] dark:border-[#D6C5AA]',
  outline:
    'bg-transparent text-[#23150E] dark:text-[#FAF7F2] border border-[#B8A58A] dark:border-[#4D3426] hover:bg-[#F7F2EA] dark:hover:bg-[#291B13] hover:border-[#3A2115] dark:hover:border-[#D6C5AA]',
  ghost:
    'bg-transparent text-[#4F3629] dark:text-[#EDE5D6] hover:bg-[#F7F2EA] dark:hover:bg-[#291B13] hover:text-[#23150E] dark:hover:text-[#FFFFFF] border border-transparent',
  danger:
    'bg-[#9A251B] text-[#FFFFFF] hover:bg-[#7E1E16] dark:bg-[#B42318] dark:hover:bg-[#912018] border border-[#7E1E16]',
};

const sizeStyles: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-xs gap-1.5',
  md: 'h-9 px-4 text-sm gap-2',
  lg: 'h-11 px-5 text-sm font-semibold gap-2',
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', size = 'md', fullWidth, type = 'button', ...props }, ref) => {
    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          'inline-flex items-center justify-center rounded-sm font-medium whitespace-nowrap shrink-0 transition-colors duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3A2115] dark:focus-visible:ring-[#D6C5AA] focus-visible:ring-offset-1 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer',
          variantStyles[variant],
          sizeStyles[size],
          fullWidth && 'w-full',
          className
        )}
        {...props}
      />
    );
  }
);

Button.displayName = 'Button';
