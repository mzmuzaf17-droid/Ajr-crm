import Image from 'next/image';
import { faceColor } from '@/lib/format';
import Link from 'next/link';
import type { ComponentProps, ReactNode } from 'react';

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ');
}

type Variant = 'primary' | 'action' | 'outline' | 'ghost' | 'danger' | 'success' | 'soft';
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-primary text-primary-fg hover:bg-primary-hover border border-transparent',
  // The one main action of a screen ("+ Yangi lid"): gold.
  action:
    'bg-action bg-linear-120 from-action to-action-end text-action-fg hover:from-action-hover hover:to-action-hover border border-transparent',
  outline: 'bg-card text-fg border border-line hover:bg-muted',
  ghost: 'bg-transparent text-fg border border-transparent hover:bg-muted',
  danger: 'bg-danger-solid text-danger-solid-fg border border-transparent hover:bg-danger-solid-hover',
  success: 'bg-success-solid text-success-solid-fg border border-transparent hover:bg-success-solid-hover',
  soft: 'bg-primary-soft text-primary-strong border border-transparent hover:brightness-95',
};
const SIZES = {
  sm: 'min-h-9 px-3 text-[13px] rounded-full',
  md: 'min-h-10 px-4 text-sm rounded-full',
  lg: 'min-h-12 px-5 text-[15px] rounded-full',
};

export function buttonClass(variant: Variant = 'primary', size: keyof typeof SIZES = 'md', extra?: string) {
  return cx(
    'inline-flex items-center justify-center gap-2 font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap',
    VARIANTS[variant],
    SIZES[size],
    extra,
  );
}

export function Button({
  variant = 'primary',
  size = 'md',
  className,
  type = 'button',
  ...props
}: ComponentProps<'button'> & { variant?: Variant; size?: keyof typeof SIZES }) {
  return <button type={type} className={buttonClass(variant, size, className)} {...props} />;
}

export function LinkButton({
  variant = 'primary',
  size = 'md',
  className,
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant; size?: keyof typeof SIZES }) {
  return <Link className={buttonClass(variant, size, className)} {...props} />;
}

export const panelClass = 'rounded-card border border-panel-line bg-card shadow-card';

/** A row of tabs or a switch: a round track with one filled choice. `inside` a panel the track is grey. */
export const segTrack = (inside = false) =>
  cx('flex flex-wrap rounded-[22px] border p-1', inside ? 'border-transparent bg-muted' : 'border-panel-line bg-card');
export const segItem = (active: boolean, extra?: string) =>
  cx(
    'flex min-h-9 items-center justify-center rounded-full px-4 text-sm font-semibold whitespace-nowrap transition-colors',
    active ? 'bg-primary text-primary-fg' : 'text-subtle hover:text-fg',
    extra,
  );

/** The number inside a tab, set apart from its name. */
export function SegCount({ active, children }: { active: boolean; children: ReactNode }) {
  return (
    <span
      className={cx(
        'min-w-6 rounded-full px-1.5 text-center text-xs leading-6 tabular-nums',
        active ? 'bg-primary-fg/20' : 'bg-muted text-fg',
      )}
    >
      {children}
    </span>
  );
}

export function Card({ className, ...props }: ComponentProps<'section'>) {
  return <section className={cx(panelClass, className)} {...props} />;
}

export function CardTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 px-5 pt-4 pb-2">
      <h2 className="text-[15px] font-bold">{children}</h2>
      {action}
    </div>
  );
}

export const inputClass =
  'w-full min-h-10 rounded-xl border border-line bg-card px-3 text-sm text-fg placeholder:text-subtle/70 focus:border-primary focus:outline-none disabled:opacity-60';

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input className={cx(inputClass, className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return <textarea className={cx(inputClass, 'py-2 min-h-20', className)} {...props} />;
}

export function Select({ className, ...props }: ComponentProps<'select'>) {
  return <select className={cx(inputClass, 'pr-8', className)} {...props} />;
}

export function Field({
  label,
  htmlFor,
  hint,
  error,
  children,
}: {
  label: string;
  htmlFor?: string;
  hint?: string;
  error?: string | null;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={htmlFor} className="text-xs font-semibold text-subtle">
        {label}
      </label>
      {children}
      {hint && !error && <p className="text-xs text-subtle">{hint}</p>}
      {error && (
        <p className="text-xs font-semibold text-danger" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function Badge({ className, ...props }: ComponentProps<'span'>) {
  return (
    <span
      className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold', className)}
      {...props}
    />
  );
}

export function Kpi({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: 'danger' | 'dark';
}) {
  return (
    <div
      className={cx(
        'min-w-0 rounded-card border px-4 py-3',
        tone === 'dark' ? 'border-sidebar bg-sidebar text-white' : 'border-panel-line bg-card shadow-card',
      )}
    >
      <div className={cx('text-xs', tone === 'dark' ? 'text-sidebar-fg' : 'text-subtle')}>{label}</div>
      <div className={cx('text-xl font-bold sm:text-2xl', tone === 'danger' && 'text-danger')}>
        {typeof value === 'string' ? <SoftUnit value={value} /> : value}
      </div>
      {hint && <div className="text-xs text-subtle">{hint}</div>}
    </div>
  );
}

/** "25 250 000 so‘m": the unit may move to the next line on narrow screens; digits never split. */
function SoftUnit({ value }: { value: string }) {
  const [num, unit] = value.split(/\u00a0(?=\D+$)/);
  return (
    <>
      {num}
      {unit && <> {unit}</>}
    </>
  );
}

/** Small number tile. */
export function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-xl bg-muted px-3 py-2.5">
      <div className="text-xs text-subtle">{label}</div>
      <div className="text-base font-bold sm:text-lg">
        <SoftUnit value={value} />
      </div>
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-line p-8 text-center">
      <p className="font-semibold">{title}</p>
      {children && <div className="max-w-md text-sm text-subtle">{children}</div>}
    </div>
  );
}

export function Avatar({
  name,
  size = 32,
  src,
}: {
  name: string | null | undefined;
  size?: number;
  /** the person's own photo (U41); without it, the first letters of the name */
  src?: string | null;
}) {
  if (src)
    return (
      <Image
        src={src}
        alt=""
        width={size}
        height={size}
        unoptimized
        className="shrink-0 rounded-full object-cover"
        style={{ width: size, height: size }}
      />
    );
  const parts = (name ?? '?')
    .replace(/[^\p{L}\s]/gu, '')
    .trim()
    .split(/\s+/);
  const ini = ((parts[0]?.[0] ?? '?') + (parts[1]?.[0] ?? '')).toUpperCase();
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center rounded-full font-bold text-white"
      style={{ background: faceColor(name), width: size, height: size, fontSize: Math.round(size * 0.38) }}
    >
      {ini}
    </span>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-[22px] leading-tight font-bold">{title}</h1>
        {subtitle && <div className="text-sm text-subtle">{subtitle}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Notice({
  tone = 'info',
  children,
}: {
  tone?: 'info' | 'warn' | 'danger' | 'success';
  children: ReactNode;
}) {
  const tones = {
    info: 'border-line bg-muted text-fg',
    warn: 'border-warning-line bg-warning-soft text-warning-strong',
    danger: 'border-danger-line bg-danger-soft text-danger-strong',
    success: 'border-success-line bg-success-soft text-success-strong',
  };
  return <div className={cx('rounded-2xl border px-4 py-3 text-sm', tones[tone])}>{children}</div>;
}
