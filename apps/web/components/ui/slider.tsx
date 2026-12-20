'use client';
import { Slider as S } from 'radix-ui';
import * as React from 'react';
import { cn } from '@/lib/utils';

export function Slider({ className, ...props }: React.ComponentProps<typeof S.Root>) {
  return (
    <S.Root className={cn('relative flex h-4 w-full touch-none select-none items-center', className)} {...props}>
      <S.Track className="relative h-[3px] w-full grow overflow-hidden rounded-full bg-line-strong">
        <S.Range className="absolute h-full bg-accent/80" />
      </S.Track>
      {(props.value ?? props.defaultValue ?? [0]).map((_, i) => (
        <S.Thumb key={i} className="block h-3 w-3 rounded-full border border-accent bg-fg shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50" />
      ))}
    </S.Root>
  );
}
