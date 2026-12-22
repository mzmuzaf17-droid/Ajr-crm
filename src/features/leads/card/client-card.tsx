'use client';
import { Check, ChevronDown, Copy, Phone } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState, useTransition } from 'react';
import type { ProductOption } from '@/components/app-shell';
import { Toast } from '@/components/toast';
import { cx, Notice } from '@/components/ui';
import { formatPhone } from '@/lib/phone';
import { STAGE_HINT, STAGE_LABEL, stageStyle, type Stage } from '@/lib/labels';
import { assignLeads } from '@/features/room/actions';
import { changeStage, logPhoneCopy } from '../actions';
import { allowedActions, StageForm, type Action } from '../stage-forms';
import { useCardShortcut } from './card-keys';
import type { Caution } from './caution-rows';

const FUNNEL: Stage[] = ['new', 'no_answer', 'consulting', 'callback', 'almost', 'confirmed'];

/** Full number with one-click copy (copy is written to the lead history). */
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
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(phone);
    } catch {
      // Clipboard blocked: nothing was copied (the number is still selectable), so nothing to log.
      return;
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
    void logPhoneCopy(lead).then(() => router.refresh());
  };
  useCardShortcut(['copy'], () => void copy());
  return (
    <div className="@container flex min-w-0 items-center gap-2 max-[360px]:grid max-[360px]:grid-cols-[minmax(0,1fr)_44px]">
      <div className="flex min-w-0 flex-1 items-center rounded-lg border border-line bg-muted pl-2.5">
        <span className="min-w-0 flex-1 text-[13px] font-semibold whitespace-nowrap tabular-nums select-all @min-[240px]:text-sm @min-[300px]:text-[15px] @min-[350px]:text-base">
          {formatPhone(phone)}
        </span>
        <button
          type="button"
          aria-label="Raqamni nusxalash"
          aria-keyshortcuts="C"
          title="Nusxalash (C)"
          className={cx(
            'flex size-10 shrink-0 items-center justify-center rounded-r-lg focus-visible:outline focus-visible:outline-primary max-sm:size-11',
            copied ? 'bg-success text-card' : 'text-subtle hover:bg-card hover:text-fg',
          )}
          onClick={() => void copy()}
        >
          {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
        </button>
      </div>
      <a
        href={dial}
        aria-label="Qo‘ng‘iroq qilish"
        title="Qo‘ng‘iroq qilish"
        className="flex h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-primary px-2 text-xs font-semibold text-primary-fg hover:bg-primary-hover"
      >
        <Phone className="size-4" aria-hidden />
        <span className="hidden min-[361px]:@min-[305px]:inline">Qo‘ng‘iroq</span>
      </a>
      <span role="status" className="sr-only">
        {copied ? 'Nusxalandi' : ''}
      </span>
    </div>
  );
}

export interface PickerLead {
  id: string;
  stage: Stage;
  stage_version: number;
  attempts: number;
  product_id: string | null;
  address: string | null;
  stageFor: string;
  /** Time spent in stages already passed: { no_answer: '3 kun' } */
  spent?: Partial<Record<Stage, string>>;
}

/** Stage under the phone: one button, a grouped list, then the details the stage needs. */
export function StagePicker({
  lead,
  products,
  cautions,
  isAdmin,
  initial,
}: {
  lead: PickerLead;
  products: ProductOption[];
  cautions: Caution[];
  isAdmin: boolean;
  initial?: string;
}) {
  const router = useRouter();
  const allowed = allowedActions(lead.stage, isAdmin);
  const [open, setOpen] = useState(false);
  const [action, setAction] = useState<Action | null>(
    initial && (allowed as string[]).includes(initial) && initial !== 'no_answer' ? (initial as Action) : null,
  );
  // Busy only while the stage is saved. The page refresh after it is not awaited: on a slow machine
  // it can hang for a long time, and the form must not stay disabled for it.
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [suggestClose, setSuggestClose] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const s = stageStyle(lead.stage);
  const idx = FUNNEL.indexOf(lead.stage);
  const meta = lead.stage === 'no_answer' ? `${lead.attempts}/5 urinish · ${lead.stageFor}` : lead.stageFor;

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  async function send(stage: Action, payload: Record<string, unknown> = {}) {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    setError(null);
    const r = await changeStage({ ...payload, lead: lead.id, stage, expected_version: lead.stage_version }).catch(
      () => ({
        ok: false as const,
        code: 'NETWORK',
        error: 'Internet bilan aloqa yo‘q. Qayta urinib ko‘ring.',
      }),
    );
    busy.current = false;
    setSaving(false);
    if (!r.ok) {
      if (r.code === 'STALE_STAGE') {
        setAction(null);
        setSuggestClose(false);
        router.refresh();
      }
      return setError(r.error);
    }
    // Close only the form that was saved: a form opened while saving (key 2) stays open.
    setAction((a) => (a === stage ? null : a));
    setSuggestClose(Boolean(r.data?.suggest_close));
    setNotice(`Saqlandi: ${STAGE_LABEL[stage]}`);
  }

  function pick(st: Action) {
    setOpen(false);
    setNotice(null);
    if (st === 'no_answer') {
      setAction(null);
      return void send('no_answer');
    }
    setAction(st);
  }

  useCardShortcut(['no_answer'], () => {
    if (!busy.current && allowed.includes('no_answer')) pick('no_answer');
  });
  // Opening the form saves nothing, so it works even while the last result is still being saved.
  useCardShortcut(['callback'], () => {
    if (allowed.includes('callback')) pick('callback');
  });

  const option = (st: Stage) => {
    const o = stageStyle(st);
    const current = st === lead.stage;
    const enabled = st !== 'new' && (allowed as Stage[]).includes(st);
    const done = !current ? lead.spent?.[st] : undefined;
    const fi = FUNNEL.indexOf(st);
    const skipped = !current && !done && fi >= 0 && fi < idx;
    return (
      <button
        key={st}
        type="button"
        role="option"
        aria-selected={current}
        disabled={!enabled}
        title={STAGE_HINT[st]}
        onClick={() => pick(st as Action)}
        className={cx(
          'flex min-h-10 items-center gap-3 rounded-[10px] px-3 text-left text-sm font-semibold transition-colors',
          current ? 'bg-primary-soft' : enabled && 'hover:bg-muted',
          (skipped || (!enabled && !done && !current)) && 'opacity-45',
          !enabled && 'cursor-default',
        )}
      >
        <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: o.dot }} />
        <span className="min-w-0 flex-1 truncate">{STAGE_LABEL[st]}</span>
        {current ? (
          <span className="text-xs font-semibold text-primary-strong">hozir</span>
        ) : done ? (
          <span className="flex items-center gap-1 text-xs font-semibold text-success">
            <Check className="size-3.5" aria-hidden />
            {done}
          </span>
        ) : null}
      </button>
    );
  };

  return (
    <div className="flex flex-col gap-2.5">
      {/* The stage and its picker; the picker holds every result (no separate result buttons). */}
      <div
        data-stage-block
        className="flex flex-col rounded-xl border border-line border-l-[3px] bg-card"
        style={{ borderLeftColor: s.dot }}
      >
        <div ref={box} className="relative">
          <button
            type="button"
            onClick={() => allowed.length && setOpen((o) => !o)}
            aria-haspopup="listbox"
            aria-expanded={open}
            aria-keyshortcuts="1 2"
            data-stage-trigger
            title={`${STAGE_HINT[lead.stage]}. Tugmalar: 1 — Ko‘tarmadi, 2 — Qayta qo‘ng‘iroq`}
            className="flex min-h-11 w-full items-center gap-2 rounded-r-[11px] px-2.5 py-1.5 text-left focus-visible:outline focus-visible:outline-primary enabled:hover:brightness-[0.97] lg:min-h-9"
            style={{ backgroundColor: s.bg }}
            disabled={!allowed.length}
          >
            <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="sr-only">Joriy etap</span>
              <span className="text-sm leading-tight font-semibold">{STAGE_LABEL[lead.stage]}</span>
              <span className="text-xs leading-5 whitespace-nowrap text-subtle">{meta}</span>
            </span>
            {allowed.length > 0 && (
              <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-primary-strong">
                <span className="hidden min-[375px]:inline">O‘zgartirish</span>
                <span className="sr-only min-[375px]:hidden">O‘zgartirish</span>
                <ChevronDown className={cx('size-3.5 transition-transform', open && 'rotate-180')} aria-hidden />
              </span>
            )}
          </button>
          {open && (
            <div
              role="listbox"
              aria-label="Etapni tanlash"
              className="absolute inset-x-0 top-[calc(100%+6px)] z-20 flex max-h-[45dvh] flex-col gap-0.5 overflow-y-auto rounded-2xl border border-line bg-card p-1.5 shadow-2xl"
            >
              {FUNNEL.map((st) => option(st))}
              <span className="mx-1 my-1.5 h-px bg-line" aria-hidden />
              {option('refused')}
              {option('invalid')}
            </div>
          )}
        </div>
      </div>
      {lead.stage === 'confirmed' && !isAdmin && (
        <p className="text-xs text-subtle">Zakaz tasdiqlangan. Uni faqat admin qaytara oladi.</p>
      )}
      {suggestClose && (
        <Notice tone="warn">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>5 marta ko‘tarmadi. Spam deb yopasizmi?</span>
            <button
              type="button"
              className="font-semibold underline"
              onClick={() => void send('invalid', { reason: 'wrong_number', note: 'Ko‘p marta ko‘tarmadi' })}
            >
              Yopish
            </button>
          </div>
        </Notice>
      )}
      {action && (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between text-sm">
            <b>{STAGE_LABEL[action]}</b>
            <button type="button" className="text-xs text-subtle hover:text-fg" onClick={() => setAction(null)}>
              Bekor qilish
            </button>
          </div>
          <StageForm
            stage={action}
            lead={lead}
            products={products}
            cautions={cautions}
            pending={saving}
            onSubmit={(p) => void send(action, p)}
          />
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm font-semibold text-danger">
          {error}
        </p>
      )}
      {notice && !error && (
        <Toast key={notice} onClose={() => setNotice(null)}>
          {notice}
        </Toast>
      )}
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
        className={cx(
          'font-semibold',
          mine === 'created' ? 'text-primary-strong' : mine === 'assigned' ? 'text-fg' : 'text-warning',
        )}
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
            className="min-h-10 rounded-[10px] border border-line bg-card px-3 text-sm"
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
