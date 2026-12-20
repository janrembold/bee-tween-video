import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import * as React from 'react';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-[5px] text-[12px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent/70 disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-3.5 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'bg-raised text-fg border border-line-strong hover:bg-[#2b2926]',
        primary: 'bg-accent text-[#1b1409] hover:bg-accent-strong',
        ghost: 'text-muted hover:text-fg hover:bg-raised',
        outline: 'border border-line-strong text-fg hover:bg-raised',
        danger: 'bg-bad/15 text-bad border border-bad/30 hover:bg-bad/25',
        active: 'bg-accent/15 text-accent border border-accent/40',
      },
      size: {
        default: 'h-7 px-2.5',
        sm: 'h-6 px-2 text-[11.5px]',
        lg: 'h-9 px-4 text-[13px]',
        icon: 'h-7 w-7',
        'icon-sm': 'h-6 w-6',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);

export type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonVariants> & { asChild?: boolean };

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, asChild, ...props }, ref) => {
  const Comp = asChild ? Slot.Root : 'button';
  return <Comp ref={ref} className={cn(buttonVariants({ variant, size }), className)} {...props} />;
});
Button.displayName = 'Button';
