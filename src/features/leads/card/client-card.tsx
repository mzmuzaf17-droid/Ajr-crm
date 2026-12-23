'use client';
import { Check, ChevronDown, Copy, Phone } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState, useTransition } from 'react';
import { cx } from '@/components/ui';
import { formatPhone } from '@/lib/phone';
import { assignLeads } from '@/features/room/actions';
import { logPhoneCopy } from '../actions';
import { useCardShortcut } from './card-keys';

/** The number is the call button; copying is next to it and is written to the lead history. */
export function PhoneCopy({
  lead,
  phone,
  dial,
}: {
  lead: string;
  phone: string;
  /** MicroSIP link (sip:/tel:/callto:) */ dial: string;
}) {
  const router = useRouter();
  const [copied, setCopied] = useState(false);
  const number = useRef<HTMLSpanElement>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(phone);
    } catch {
      // Clipboard blocked: nothing was copied, so nothing to log. Select the number: Ctrl + C takes it.
      if (number.current) window.getSelection()?.selectAllChildren(number.current);
      return;
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
    void logPhoneCopy(lead).then(() => router.refresh());
  };
  useCardShortcut(['copy'], () => void copy());
  return (
    <div className="flex min-w-0 items-center gap-2">
      <a
        href={dial}
        aria-label={`Qo‘ng‘iroq qilish: ${formatPhone(phone)}`}
        title="Qo‘ng‘iroq qilish"
        className="flex min-h-11 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-full bg-call px-2 text-call-fg hover:bg-call-hover"
      >
        <Phone className="size-4 shrink-0" aria-hidden />
        <span
          ref={number}
          data-phone
          className="min-w-0 text-[15px] font-semibold whitespace-nowrap tabular-nums max-[340px]:text-sm"
        >
          {formatPhone(phone)}
        </span>
      </a>
      <button
        type="button"
        aria-label="Raqamni nusxalash"
        aria-keyshortcuts="C"
        title="Nusxalash (C)"
        className={cx(
          'grid size-11 shrink-0 place-items-center rounded-full border transition-colors',
          copied ? 'border-transparent bg-success text-card' : 'border-line bg-card text-fg hover:bg-muted',
        )}
        onClick={() => void copy()}
      >
        {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
      </button>
      <span role="status" className="sr-only">
        {copied ? 'Nusxalandi' : ''}
      </span>
    </div>
  );
}

/**
 * V7-9: a tag next to the client name instead of the "Mas’ul" row. An operator sees how the lead is theirs
 * ("Siz yaratgan" / "Sizga biriktirilgan"); ROP / admin see the owner's name and change it from the tag.
 */
export function OwnerTag({
  lead,
  mine,
  name,
  since,
  operators,
}: {
  lead: string;
  /** operator view: created by me, given to me, or nobody's yet */
  mine?: 'created' | 'assigned' | 'none';
  name: string | null;
  since: string | null;
  /** ROP / admin: operators this lead can be given to */
  operators?: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLSpanElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const selectId = useId();

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  const pill =
    'inline-flex min-h-6 max-w-full items-center gap-1 rounded-full px-2 text-xs font-semibold whitespace-nowrap';
  if (!operators) {
    const text = mine === 'created' ? 'Siz yaratgan' : mine === 'assigned' ? 'Sizga biriktirilgan' : 'Biriktirilmagan';
    // Plain words in the line under the name; only "nobody's yet" asks for attention.
    return (
      <span
        data-owner-tag
        title={since ?? undefined}
        className={cx('whitespace-nowrap', mine === 'none' && 'font-semibold text-warning')}
      >
        {text}
      </span>
    );
  }
  return (
    <span ref={box} data-owner-tag className="relative inline-flex max-w-full">
      <button
        ref={trigger}
        type="button"
        aria-label={`Mas’ul: ${name ?? 'yo‘q'} — almashtirish`}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={since ? `Mas’ul · ${since}` : 'Mas’ulni tanlash'}
        onClick={() => (setError(null), setOpen((o) => !o))}
        className={cx(
          pill,
          'border focus-visible:outline-2 focus-visible:outline-primary',
          name
            ? 'border-line bg-muted text-fg hover:bg-primary-soft'
            : 'border-warning/40 bg-warning/15 text-warning hover:brightness-95',
        )}
      >
        <span className="truncate">{name ?? 'Mas’ul yo‘q'}</span>
        <ChevronDown className={cx('size-3 shrink-0 transition-transform', open && 'rotate-180')} aria-hidden />
      </button>
      {open && (
        <span
          role="dialog"
          aria-label="Mas’ulni almashtirish"
          className="absolute top-[calc(100%+4px)] left-0 z-30 flex w-60 max-w-[calc(100vw-2rem)] flex-col gap-1.5 rounded-xl border border-line bg-card p-2 shadow-xl"
        >
          <label htmlFor={selectId} className="text-xs font-semibold text-subtle">
            Operatorni tanlang
          </label>
          <select
            id={selectId}
            autoFocus
            defaultValue=""
            disabled={pending}
            className="min-h-10 rounded-xl border border-line bg-card px-3 text-sm"
            onChange={(e) => {
              const op = e.target.value;
              if (!op) return;
              setError(null);
              start(async () => {
                const r = await assignLeads([lead], op);
                if (!r.ok) return setError(r.error);
                setOpen(false);
                router.refresh();
              });
            }}
          >
            <option value="">Operatorni tanlang…</option>
            {operators.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
          {error && (
            <span role="alert" className="text-xs font-semibold text-danger">
              {error}
            </span>
          )}
        </span>
      )}
    </span>
  );
}
