import * as React from 'react';
import { cn } from '@/lib/utils';

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, ...props }, ref) => (
  <input
    ref={ref}
    className={cn(
      'h-7 w-full rounded-[5px] border border-line bg-bg px-2 text-[12px] text-fg placeholder:text-subtle focus:border-accent/60 focus:outline-none disabled:opacity-50',
      className,
    )}
    {...props}
  />
));
Input.displayName = 'Input';

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn('w-full rounded-[5px] border border-line bg-bg px-2 py-1.5 text-[12px] leading-relaxed text-fg placeholder:text-subtle focus:border-accent/60 focus:outline-none', className)}
    {...props}
  />
));
Textarea.displayName = 'Textarea';

export function NativeSelect({ className, children, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn('h-7 w-full appearance-none rounded-[5px] border border-line bg-bg bg-[length:10px] bg-[right_8px_center] bg-no-repeat px-2 pr-6 text-[12px] text-fg focus:border-accent/60 focus:outline-none', className)}
      style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 6'%3E%3Cpath d='M1 1l4 4 4-4' stroke='%239a938a' fill='none' stroke-width='1.4'/%3E%3C/svg%3E\")" }}
      {...props}
    >
      {children}
    </select>
  );
}
