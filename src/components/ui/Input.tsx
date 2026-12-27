import React from 'react';
import { cn } from '../../utilities/cn';

const controlBase =
  'w-full rounded-sm border bg-[#FFFFFF] dark:bg-[#1A100B] text-sm text-[#23150E] dark:text-[#FAF7F2] placeholder:text-[#8A6E5C] dark:placeholder:text-[#9A806E] transition-colors duration-100 focus:outline-none focus:ring-1 focus:ring-[#3A2115] focus:border-[#3A2115] dark:focus:ring-[#D6C5AA] dark:focus:border-[#D6C5AA] disabled:opacity-55 disabled:cursor-not-allowed';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ label, hint, error, id, className, ...props }, ref) => {
    const generatedId = React.useId();
    const inputId = id ?? generatedId;

    return (
      <div className="w-full space-y-1">
        {label && (
          <label
            htmlFor={inputId}
            className="block text-xs font-semibold text-[#23150E] dark:text-[#F5F0E6]"
          >
            {label}
          </label>
        )}
        <input
          ref={ref}
          id={inputId}
          aria-invalid={Boolean(error)}
          className={cn(
            controlBase,
            'h-9 px-3',
            error
              ? 'border-[#9A251B] dark:border-[#F04438]'
              : 'border-[#C2AE8E] dark:border-[#4D3426]',
            className
          )}
          {...props}
        />
        {error ? (
          <p className="text-xs text-[#9A251B] dark:text-[#FDA29B]">{error}</p>
        ) : hint ? (
          <p className="text-xs text-[#6E5242] dark:text-[#C0B099]">{hint}</p>
        ) : null}
      </div>
    );
  }
);
Input.displayName = 'Input';

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  hint?: string;
  error?: string;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ label, hint, error, id, className, rows = 3, ...props }, ref) => {
    const generatedId = React.useId();
    const fieldId = id ?? generatedId;

    return (
      <div className="w-full space-y-1">
        {label && (
          <label
            htmlFor={fieldId}
            className="block text-xs font-semibold text-[#23150E] dark:text-[#F5F0E6]"
          >
            {label}
          </label>
        )}
        <textarea
          ref={ref}
          id={fieldId}
          rows={rows}
          aria-invalid={Boolean(error)}
          className={cn(
            controlBase,
            'px-3 py-2 resize-y',
            error
              ? 'border-[#9A251B] dark:border-[#F04438]'
              : 'border-[#C2AE8E] dark:border-[#4D3426]',
            className
          )}
          {...props}
        />
        {error ? (
          <p className="text-xs text-[#9A251B] dark:text-[#FDA29B]">{error}</p>
        ) : hint ? (
          <p className="text-xs text-[#6E5242] dark:text-[#C0B099]">{hint}</p>
        ) : null}
      </div>
    );
  }
);
Textarea.displayName = 'Textarea';

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  hint?: string;
  error?: string;
  options: SelectOption[];
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ label, hint, error, options, id, className, ...props }, ref) => {
    const generatedId = React.useId();
    const selectId = id ?? generatedId;

    return (
      <div className="w-full space-y-1">
        {label && (
          <label
            htmlFor={selectId}
            className="block text-xs font-semibold text-[#23150E] dark:text-[#F5F0E6]"
          >
            {label}
          </label>
        )}
        <select
          ref={ref}
          id={selectId}
          aria-invalid={Boolean(error)}
          className={cn(
            controlBase,
            'h-9 px-2.5 cursor-pointer',
            error
              ? 'border-[#9A251B] dark:border-[#F04438]'
              : 'border-[#C2AE8E] dark:border-[#4D3426]',
            className
          )}
          {...props}
        >
          {options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        {error ? (
          <p className="text-xs text-[#9A251B] dark:text-[#FDA29B]">{error}</p>
        ) : hint ? (
          <p className="text-xs text-[#6E5242] dark:text-[#C0B099]">{hint}</p>
        ) : null}
      </div>
    );
  }
);
Select.displayName = 'Select';
