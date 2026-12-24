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
    'bg-[#3A2115] text-[#FFFFFF] hover:bg-[#2B180F] active:bg-[#1E100A] dark:bg-[#D6C5AA] dark:text-[#23150E] dark:hover:bg-[#E5DAC8] border border-transparent',
  secondary:
    'bg-[#EFE7DA] text-[#23150E] hover:bg-[#E5DAC8] dark:bg-[#291B13] dark:text-[#FAF7F2] dark:hover:bg-[#38251B] border border-transparent',
  accent:
    'bg-[#D6C5AA] text-[#23150E] hover:bg-[#C2AE8E] active:bg-[#AE9978] font-semibold dark:bg-[#D6C5AA] dark:text-[#23150E] dark:hover:bg-[#E5DAC8] border border-transparent',
  outline:
    'bg-transparent text-[#23150E] dark:text-[#FAF7F2] border border-[#D4C4AC] dark:border-[#4D3426] hover:bg-[#F7F2EA] dark:hover:bg-[#291B13]',
  ghost:
    'bg-transparent text-[#4F3629] dark:text-[#EDE5D6] hover:bg-[#F7F2EA] dark:hover:bg-[#291B13] hover:text-[#23150E] dark:hover:text-[#FFFFFF] border border-transparent',
  danger:
    'bg-[#B42318] text-white hover:bg-[#912018] dark:bg-[#D92D20] dark:hover:bg-[#B42318] border border-transparent',
};

const sizeStyles: Record<ButtonSize, string> = {
  sm: 'h-9 px-3.5 text-xs gap-1.5',
  md: 'h-10 px-5 text-sm gap-2',
  lg: 'h-12 px-6 text-sm font-semibold gap-2.5',
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', size = 'md', fullWidth, type = 'button', ...props }, ref) => {
    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          'inline-flex items-center justify-center rounded-lg font-medium whitespace-nowrap shrink-0 transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D6C5AA] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FFFFFF] dark:focus-visible:ring-offset-[#140C08] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer',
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
