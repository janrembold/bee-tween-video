'use client';
import { Dialog as D, Switch as Sw, Tabs as T, Tooltip as Tt } from 'radix-ui';
import { X } from 'lucide-react';
import * as React from 'react';
import { cn } from '@/lib/utils';

export const Tabs = T.Root;
export function TabsList({ className, ...p }: React.ComponentProps<typeof T.List>) {
  return <T.List className={cn('flex h-8 items-stretch gap-0.5 border-b border-line px-1', className)} {...p} />;
}
export function TabsTrigger({ className, ...p }: React.ComponentProps<typeof T.Trigger>) {
  return (
    <T.Trigger
      className={cn(
        'relative px-2 text-[11.5px] text-muted transition-colors hover:text-fg data-[state=active]:text-fg data-[state=active]:after:absolute data-[state=active]:after:inset-x-1 data-[state=active]:after:-bottom-px data-[state=active]:after:h-[2px] data-[state=active]:after:bg-accent',
        className,
      )}
      {...p}
    />
  );
}
export const TabsContent = T.Content;

export function Switch({ className, ...p }: React.ComponentProps<typeof Sw.Root>) {
  return (
    <Sw.Root className={cn('relative inline-flex h-4 w-7 shrink-0 cursor-pointer items-center rounded-full border border-line-strong bg-bg transition-colors data-[state=checked]:border-accent/60 data-[state=checked]:bg-accent/30', className)} {...p}>
      <Sw.Thumb className="block h-3 w-3 translate-x-0.5 rounded-full bg-muted transition-transform data-[state=checked]:translate-x-[13px] data-[state=checked]:bg-accent" />
    </Sw.Root>
  );
}

export function Tooltip({ label, children, side = 'bottom' }: { label: React.ReactNode; children: React.ReactNode; side?: 'top' | 'bottom' | 'left' | 'right' }) {
  return (
    <Tt.Root delayDuration={350}>
      <Tt.Trigger asChild>{children}</Tt.Trigger>
      <Tt.Portal>
        <Tt.Content side={side} sideOffset={6} className="z-50 rounded border border-line-strong bg-raised px-2 py-1 text-[11px] text-fg shadow-lg">
          {label}
        </Tt.Content>
      </Tt.Portal>
    </Tt.Root>
  );
}
export const TooltipProvider = Tt.Provider;

export function Dialog({ open, onOpenChange, title, children, width = 520 }: { open: boolean; onOpenChange: (o: boolean) => void; title: string; children: React.ReactNode; width?: number }) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-40 bg-black/60" />
        <D.Content style={{ width }} className="fixed left-1/2 top-1/2 z-50 max-h-[85vh] -translate-x-1/2 -translate-y-1/2 overflow-auto rounded-lg border border-line-strong bg-panel shadow-2xl focus:outline-none">
          <div className="flex h-10 items-center justify-between border-b border-line px-4">
            <D.Title className="text-[13px] font-semibold">{title}</D.Title>
            <D.Close className="text-muted hover:text-fg">
              <X className="size-4" />
            </D.Close>
          </div>
          <D.Description className="sr-only">{title}</D.Description>
          <div className="p-4">{children}</div>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

export function Field({ label, children, hint, className }: { label: string; children: React.ReactNode; hint?: string; className?: string }) {
  return (
    <label className={cn('grid grid-cols-[92px_1fr] items-center gap-2 py-[3px]', className)}>
      <span className="truncate text-[11.5px] text-muted" title={hint ?? label}>
        {label}
      </span>
      <div className="min-w-0">{children}</div>
    </label>
  );
}

export function Section({ title, children, actions }: { title: string; children: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="border-b border-line px-3 py-2.5">
      <div className="mb-1.5 flex items-center justify-between">
        <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-subtle">{title}</h3>
        {actions}
      </div>
      {children}
    </div>
  );
}

export function Badge({ tone = 'muted', children, className }: { tone?: 'muted' | 'ok' | 'warn' | 'bad' | 'info' | 'accent'; children: React.ReactNode; className?: string }) {
  const tones = {
    muted: 'bg-raised text-muted border-line-strong',
    ok: 'bg-ok/12 text-ok border-ok/30',
    warn: 'bg-warn/12 text-warn border-warn/30',
    bad: 'bg-bad/12 text-bad border-bad/30',
    info: 'bg-info/12 text-info border-info/30',
    accent: 'bg-accent/12 text-accent border-accent/30',
  };
  return <span className={cn('inline-flex h-[18px] items-center rounded border px-1.5 text-[10.5px] font-medium', tones[tone], className)}>{children}</span>;
}
