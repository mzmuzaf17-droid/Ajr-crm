'use client';
import { Check, ChevronDown, ShoppingCart, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { ProductOption } from '@/components/app-shell';
import { Overlay } from '@/components/overlay';
import { Toast } from '@/components/toast';
import { buttonClass, cx } from '@/components/ui';
import { STAGE_HINT, STAGE_LABEL, stageStyle, type Stage } from '@/lib/labels';
import { changeStage } from '../actions';
import { allowedActions, StageForm, type Action } from '../stage-forms';
import { cardAction, useCardShortcut } from './card-keys';
import type { Caution } from './caution-rows';

const FUNNEL: Stage[] = ['new', 'no_answer', 'consulting', 'callback', 'almost', 'confirmed'];
const ENDS: Stage[] = ['refused', 'invalid'];

export interface StageLead {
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

/** The floating box under the row (a list or a short form); on a phone it opens inside the row's panel. */
const POP =
  'z-20 flex flex-col outline-none max-lg:mt-2 max-lg:w-full max-lg:basis-full max-lg:border-t max-lg:border-line max-lg:pt-3 lg:absolute lg:top-[calc(100%+8px)] lg:max-h-[calc(100dvh-6.5rem)] lg:overflow-y-auto lg:rounded-2xl lg:border lg:border-line lg:bg-card lg:shadow-2xl';

/**
 * The top row of the customer card (U31): the way back, every stage as an arrow, Atkaz and Spam, then the look
 * and the place in the list. An arrow moves the lead there (a stage that needs details asks for them right under
 * the row); the current stage opens the whole list. Keys: 1 Ko‘tarmadi, 2 Qayta aloqa, B buyurtma.
 */
export function StageBar({
  lead,
  products,
  cautions,
  isAdmin,
  initial,
  back,
  children,
}: {
  lead: StageLead;
  products: ProductOption[];
  cautions: Caution[];
  isAdmin: boolean;
  initial?: string;
  back: ReactNode;
  children: ReactNode;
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
  /** Where the floating box starts: under the arrow that opened it. */
  const [at, setAt] = useState(0);
  const bar = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLDivElement>(null);
  const small = action !== null && action !== 'confirmed';

  const stepOf = (st: Stage) => bar.current?.querySelector<HTMLElement>(`[data-step="${st}"]`) ?? null;
  const placeUnder = (st: Stage) => {
    const step = stepOf(st);
    if (step && bar.current)
      setAt(Math.max(0, Math.round(step.getBoundingClientRect().left - bar.current.getBoundingClientRect().left)));
  };

  // Phones: the row is longer than the screen, so it starts at the current stage (also after the screen is turned).
  useLayoutEffect(() => {
    const row = strip.current;
    if (!row) return;
    const centre = () => {
      const now = row.querySelector<HTMLElement>('[aria-current="step"]');
      if (now) row.scrollLeft = now.offsetLeft - (row.clientWidth - now.offsetWidth) / 2;
    };
    centre();
    const size = new ResizeObserver(centre);
    size.observe(row);
    return () => size.disconnect();
  }, [lead.stage]);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      const t = e.target as Element;
      if (!list.current?.contains(t) && !t.closest('[data-stage-trigger]')) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  useEffect(() => {
    if (small) form.current?.focus({ preventScroll: true });
  }, [small, action]);

  useEffect(() => {
    if (!open && !small) return;
    const esc = (e: KeyboardEvent) => {
      // A calendar or a dialog on top takes its own Esc.
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (open) return setOpen(false);
      const from = action;
      setAction(null);
      setError(null);
      if (from) bar.current?.querySelector<HTMLElement>(`[data-step="${from}"]`)?.focus();
    };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [open, small, action]);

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
    setError(null);
    if (st === 'no_answer') {
      setAction(null);
      return void send('no_answer');
    }
    placeUnder(st);
    setAction(st);
  }

  useCardShortcut(['no_answer'], () => {
    if (!busy.current && allowed.includes('no_answer')) pick('no_answer');
  });
  // Opening the form saves nothing, so it works even while the last result is still being saved.
  useCardShortcut(['callback', 'order'], (a) => {
    const st = a === 'order' ? 'confirmed' : 'callback';
    if (allowed.includes(st)) pick(st);
  });

  const toggleList = () => {
    if (!allowed.length) return;
    placeUnder(lead.stage);
    setAction(null);
    setOpen((o) => !o);
  };

  /** The current stage: what it is, for how long, and the whole list of results behind it. */
  const now = (st: Stage, className: string, before?: ReactNode) => (
    <button
      key={st}
      type="button"
      data-step={st}
      data-stage-trigger
      aria-current="step"
      aria-haspopup="listbox"
      aria-expanded={open}
      aria-keyshortcuts="1 2"
      title={`${STAGE_HINT[st]}. Tugmalar: 1 — Ko‘tarmadi, 2 — Qayta qo‘ng‘iroq`}
      disabled={!allowed.length}
      onClick={toggleList}
      className={cx(className, 'bg-primary text-primary-fg enabled:hover:bg-primary-hover')}
    >
      {before}
      <span className="sr-only">Joriy etap</span>
      <span>{STAGE_LABEL[st]}</span>
      <span className="text-xs font-medium opacity-90">
        {st === 'no_answer' ? (
          <>
            {lead.attempts}/5 urinish<span className="hidden @min-[56rem]:inline"> · {lead.stageFor}</span>
          </>
        ) : (
          lead.stageFor
        )}
      </span>
      {allowed.length > 0 && (
        <>
          <span className="sr-only">O‘zgartirish</span>
          <ChevronDown className={cx('size-3.5 shrink-0 transition-transform', open && 'rotate-180')} aria-hidden />
        </>
      )}
    </button>
  );

  const seg =
    'stage-seg flex min-h-11 shrink-0 grow items-center justify-center gap-1.5 bg-muted px-4 text-[13px] font-semibold whitespace-nowrap transition-colors first:rounded-l-full first:pl-3.5 last:rounded-r-full last:pr-4 lg:min-h-10 xl:text-sm';
  const step = (st: Stage) => {
    if (st === lead.stage) return now(st, seg);
    const spent = lead.spent?.[st];
    const enabled = (allowed as Stage[]).includes(st);
    return (
      <button
        key={st}
        type="button"
        data-step={st}
        disabled={!enabled}
        title={STAGE_HINT[st]}
        onClick={() => pick(st as Action)}
        className={cx(
          seg,
          spent ? 'bg-primary-soft text-fg' : enabled ? 'text-fg' : 'text-subtle',
          enabled && 'hover:brightness-95 dark:hover:brightness-125',
          !enabled && 'cursor-default',
        )}
      >
        {spent && <Check className="size-3.5 shrink-0 text-primary" aria-hidden />}
        {STAGE_LABEL[st]}
        {spent && (
          <span className="hidden text-xs font-medium text-subtle @min-[56rem]:inline max-lg:inline">{spent}</span>
        )}
      </button>
    );
  };

  const end = (st: Stage) => {
    const dot = <span aria-hidden className="size-2 rounded-full" style={{ background: stageStyle(st).dot }} />;
    const pill =
      'flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-3.5 text-[13px] font-semibold whitespace-nowrap transition-colors lg:min-h-10 xl:text-sm';
    if (st === lead.stage)
      return now(
        st,
        cx(pill, 'border-transparent'),
        <span aria-hidden className="size-2 rounded-full bg-primary-fg" />,
      );
    if (!(allowed as Stage[]).includes(st)) return null;
    return (
      <button
        key={st}
        type="button"
        data-step={st}
        title={STAGE_HINT[st]}
        onClick={() => pick(st as Action)}
        className={cx(pill, 'border-line bg-card text-fg hover:bg-muted')}
      >
        {dot}
        {STAGE_LABEL[st]}
      </button>
    );
  };

  const option = (st: Stage) => {
    const o = stageStyle(st);
    const current = st === lead.stage;
    const enabled = (allowed as Stage[]).includes(st);
    const done = !current ? lead.spent?.[st] : undefined;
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
          'flex min-h-10 items-center gap-3 rounded-xl px-3 text-left text-sm font-semibold transition-colors',
          current ? 'bg-primary-soft' : enabled && 'hover:bg-muted',
          // Only a stage that cannot be picked is dimmed: "Ko‘tarmadi" is the usual result of any call.
          !enabled && !done && !current && 'opacity-45',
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

  const formFor = (st: Action) => (
    <StageForm
      stage={st}
      lead={lead}
      products={products}
      cautions={cautions}
      pending={saving}
      onSubmit={(p) => void send(st, p)}
    />
  );
  const problem = error && (
    <p role="alert" className="text-sm font-semibold text-danger">
      {error}
    </p>
  );
  const left = (width: string) => ({ '--at': `min(${at}px, calc(100% - ${width}))` }) as CSSProperties;

  return (
    <header data-workspace-header="card" className="z-30 min-w-0 lg:sticky lg:top-2.5">
      <div
        ref={bar}
        className="relative flex min-w-0 flex-wrap items-center gap-2 rounded-[28px] border border-panel-line bg-card p-2 shadow-card lg:flex-nowrap"
      >
        {back}
        <div
          ref={strip}
          role="group"
          aria-label="Etaplar"
          className="@container relative flex min-w-0 grow basis-[calc(100%-3.25rem)] overflow-x-auto rounded-full [scrollbar-width:none] lg:shrink lg:basis-0"
        >
          <div className="flex min-w-max grow">{FUNNEL.map(step)}</div>
        </div>
        {ENDS.map(end)}
        {children}

        {open && (
          <div
            ref={list}
            role="listbox"
            aria-label="Etapni tanlash"
            style={left('19rem')}
            className={cx(POP, 'gap-0.5 lg:left-(--at) lg:w-[19rem] lg:p-1.5')}
          >
            {FUNNEL.map(option)}
            <span className="mx-1 my-1.5 h-px shrink-0 bg-line" aria-hidden />
            {ENDS.map(option)}
          </div>
        )}

        {small && (
          <div
            ref={form}
            data-stage-form
            role="dialog"
            aria-label={STAGE_LABEL[action]}
            tabIndex={-1}
            style={left('27rem')}
            className={cx(POP, 'gap-3 max-lg:px-2 max-lg:pb-2 lg:left-(--at) lg:w-[27rem] lg:p-4')}
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold">{STAGE_LABEL[action]}</h2>
              <button
                type="button"
                className="-mr-2 min-h-9 rounded-full px-2.5 text-[13px] font-semibold text-subtle hover:bg-muted hover:text-fg"
                onClick={() => {
                  stepOf(action)?.focus();
                  setAction(null);
                  setError(null);
                }}
              >
                Bekor qilish
              </button>
            </div>
            {formFor(action)}
            {problem}
          </div>
        )}

        {!small && action !== 'confirmed' && (error || suggestClose) && (
          <div className={cx(POP, 'gap-2 max-lg:px-2 max-lg:pb-2 lg:left-2 lg:w-[27rem] lg:p-3.5')}>
            {problem}
            {suggestClose && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-warning-strong">
                <span>5 marta ko‘tarmadi. Spam deb yopasizmi?</span>
                <button
                  type="button"
                  className={buttonClass('outline', 'sm')}
                  onClick={() => void send('invalid', { reason: 'wrong_number', note: 'Ko‘p marta ko‘tarmadi' })}
                >
                  Yopish
                </button>
              </div>
            )}
            <button
              type="button"
              aria-label="Xabarni yopish"
              className="absolute top-2 right-2 grid size-8 place-items-center rounded-full text-subtle hover:bg-muted"
              onClick={() => {
                setError(null);
                setSuggestClose(false);
              }}
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>
        )}
      </div>

      {action === 'confirmed' && (
        <Overlay
          title="Buyurtma urish"
          wide
          onClose={() => {
            setAction(null);
            setError(null);
          }}
        >
          {formFor('confirmed')}
          {problem}
        </Overlay>
      )}
      {notice && !error && (
        <Toast key={notice} onClose={() => setNotice(null)}>
          {notice}
        </Toast>
      )}
    </header>
  );
}

/** The one main action of the card: opens the order window. */
export function OrderButton({ className }: { className?: string }) {
  return (
    <button
      type="button"
      aria-keyshortcuts="B"
      title="Buyurtma urish (B)"
      onClick={() => cardAction('order')}
      className={buttonClass('action', 'lg', cx('w-full', className))}
    >
      <ShoppingCart className="size-[18px]" aria-hidden /> Buyurtma urish
    </button>
  );
}
