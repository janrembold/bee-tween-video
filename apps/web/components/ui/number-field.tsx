'use client';
import * as React from 'react';
import { cn } from '@/lib/utils';
import { Slider } from './slider';

/**
 * Numeric input with drag-to-scrub on the label area and an optional slider.
 * onChange fires continuously; onCommit once at the end of a drag (for undo grouping).
 */
export function NumberField({
  value,
  onChange,
  min,
  max,
  step = 1,
  unit,
  slider = true,
  precision,
  className,
}: {
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  slider?: boolean;
  precision?: number;
  className?: string;
}) {
  const decimals = precision ?? (step < 0.01 ? 3 : step < 0.1 ? 2 : step < 1 ? 1 : 0);
  const [text, setText] = React.useState(value.toFixed(decimals));
  const focused = React.useRef(false);
  React.useEffect(() => {
    if (!focused.current) setText(value.toFixed(decimals));
  }, [value, decimals]);
  const clamp = (v: number) => Math.min(max, Math.max(min, Math.round(v / step) * step));
  const commit = () => {
    const v = Number(text.replace(',', '.'));
    if (Number.isFinite(v)) onChange(clamp(v));
    else setText(value.toFixed(decimals));
  };
  return (
    <div className={cn('flex items-center gap-2', className)}>
      {slider && <Slider value={[value]} min={min} max={max} step={step} onValueChange={([v]) => v !== undefined && onChange(clamp(v))} className="flex-1" />}
      <div className="relative">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onFocus={() => (focused.current = true)}
          onBlur={() => {
            focused.current = false;
            commit();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
            if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
              e.preventDefault();
              const d = (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1);
              onChange(clamp(value + d));
            }
          }}
          className={cn('tabular h-6 rounded border border-line bg-bg px-1.5 text-right text-[11.5px] focus:border-accent/60 focus:outline-none', slider ? 'w-[58px]' : 'w-full', unit && 'pr-5')}
        />
        {unit && <span className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 text-[10px] text-subtle">{unit}</span>}
      </div>
    </div>
  );
}

export function ColorField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const hex = value.slice(0, 7);
  return (
    <div className="flex items-center gap-2">
      <label className="relative h-6 w-8 shrink-0 cursor-pointer overflow-hidden rounded border border-line-strong" style={{ background: hex }}>
        <input type="color" value={hex} onChange={(e) => onChange(e.target.value.toUpperCase())} className="absolute inset-0 cursor-pointer opacity-0" />
      </label>
      <input
        defaultValue={hex.toUpperCase()}
        key={hex}
        onBlur={(e) => /^#[0-9a-fA-F]{6}$/.test(e.target.value) && onChange(e.target.value.toUpperCase())}
        className="tabular h-6 w-full rounded border border-line bg-bg px-1.5 font-mono text-[11px] uppercase focus:border-accent/60 focus:outline-none"
      />
    </div>
  );
}
