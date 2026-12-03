'use client';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  FoldHorizontal,
  GripVertical,
  Loader2,
  Phone,
  PhoneMissed,
  RotateCcw,
  UnfoldHorizontal,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { type CSSProperties, useEffect, useEffectEvent, useMemo, useRef, useState, useTransition } from 'react';
import type { ProductOption } from '@/components/app-shell';
import { Overlay } from '@/components/overlay';
import { Avatar, cx } from '@/components/ui';
import { date, money, time, when } from '@/lib/format';
import { formatPhone } from '@/lib/phone';
import { STAGE_LABEL, stageStyle, type Stage } from '@/lib/labels';
import { useNow } from '@/lib/use-now';
import { changeStage, logPhoneCopy } from './actions';
import { saveCollapsed } from './board-prefs';
import { StageForm } from './stage-forms';
import { allowedActions, dropMode, type Action } from './stage-rules';

export interface KanbanCard {
  id: string;
  stage: Stage;
  stage_version: number;
  full_name: string;
  phone: string;
  product_id: string | null;
  product_name: string | null;
  address: string | null;
  source_name: string;
  attempts: number;
  next_due: string | null;
  order_total: number | null;
  is_repeat: boolean;
  owner_name: string | null;
  created_at: string;
  /** MicroSIP / tel: link for the call button */
  dial: string;
}

type Column = { stage: Stage; count: number; cards: KanbanCard[] };

/** Mouse: drag starts after a small move (a plain click still opens the card). Touch: press and hold. */
const MOVE_START = 6;
const TOUCH_HOLD_MS = 280;
const TOUCH_SLOP = 10;
/** Distance from the board edge where the board scrolls by itself while dragging. */
const EDGE = 90;

interface Session {
  card: KanbanCard;
  pointerId: number;
  touch: boolean;
  startX: number;
  startY: number;
  x: number;
  y: number;
  dx: number;
  dy: number;
  width: number;
  active: boolean;
  timer: number | null;
}

interface Ghost {
  card: KanbanCard;
  x: number;
  y: number;
  dx: number;
  dy: number;
  width: number;
}

/** Scrolls the board so the column of `stage` is at its left edge. */
function scrollToStage(board: HTMLElement | null, stage: Stage, smooth = true) {
  const el = board?.querySelector<HTMLElement>(`[data-stage="${stage}"]`);
  if (!board || !el) return;
  // The board is `relative`, so offsetLeft is measured from the board's own start.
  board.scrollTo({ left: el.offsetLeft, behavior: smooth ? 'smooth' : 'auto' });
}

/** Drop target under the pointer: a column, or its chip in the bar above the board. */
const stageAt = (x: number, y: number): Stage | null => {
  const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-stage],[data-jump]');
  return ((el?.dataset.stage ?? el?.dataset.jump) as Stage | undefined) ?? null;
};

export function Kanban({
  boardPath,
  columns,
  isAdmin,
  products,
  collapsed: initialCollapsed = [],
}: {
  boardPath: '/lidlar' | '/baza';
  columns: Column[];
  isAdmin: boolean;
  products: ProductOption[];
  /** columns folded to a narrow strip (cookie) */
  collapsed?: Stage[];
}) {
  const router = useRouter();
  const sp = useSearchParams();
  const now = useNow();
  const [ghost, setGhost] = useState<Ghost | null>(null);
  const [over, setOver] = useState<Stage | null>(null);
  const [form, setForm] = useState<{ card: KanbanCard; stage: Action } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState<Set<string>>(() => new Set());
  const [pending, start] = useTransition();
  /** Cards already moved on screen while the server saves them (lead id → new stage). */
  const [moved, setMoved] = useState<Record<string, Stage>>({});
  const [shown, setShown] = useState(columns);
  if (shown !== columns) {
    // Fresh data from the server has the saved stages; a card still being saved stays where it was dropped.
    setShown(columns);
    setMoved((m) => Object.fromEntries(Object.entries(m).filter(([id]) => saving.has(id))));
  }

  const [folded, setFolded] = useState<Stage[]>(initialCollapsed);
  const fold = (stage: Stage, on: boolean) => {
    const next = on ? [...folded.filter((x) => x !== stage), stage] : folded.filter((x) => x !== stage);
    setFolded(next);
    saveCollapsed(next, boardPath);
  };
  const board = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLDivElement>(null);
  /** Which columns are on screen and whether the board can scroll further (bar above the board). */
  const [seen, setSeen] = useState<{ visible: Stage[]; start: boolean; end: boolean }>({
    visible: [],
    start: true,
    end: true,
  });
  const session = useRef<Session | null>(null);
  /** Starts a press (set by the effect below, which owns the drag listeners). */
  const begin = useRef<(s: Session) => void>(() => {});
  const suppressClick = useRef(false);

  const view = useMemo(() => {
    const ids = Object.keys(moved);
    if (!ids.length) return columns;
    const cols = columns.map((c) => ({ ...c, cards: [...c.cards] }));
    const byStage = new Map(cols.map((c) => [c.stage, c]));
    for (const id of ids) {
      const to = moved[id]!;
      const from = cols.find((c) => c.cards.some((x) => x.id === id));
      const target = byStage.get(to);
      if (!from || from.stage === to) continue;
      const card = from.cards.find((x) => x.id === id)!;
      from.cards = from.cards.filter((x) => x.id !== id);
      from.count = Math.max(0, from.count - 1);
      if (target) {
        target.cards.unshift({ ...card, stage: to });
        target.count += 1;
      }
    }
    return cols;
  }, [columns, moved]);

  const open = (id: string) => {
    const p = new URLSearchParams(sp.toString());
    p.delete('view');
    router.push(`/lid/${id}${p.size ? `?${p}` : ''}`);
  };

  const listHref = (stage: Stage) => {
    const p = new URLSearchParams(sp.toString());
    p.set('view', 'list');
    p.set('etap', stage);
    return `${boardPath}?${p}`;
  };

  /** Saves the new stage; the card is already in its new column, it goes back if the server refuses. */
  function move(card: KanbanCard, stage: Action, payload: Record<string, unknown> = {}) {
    setError(null);
    setNotice(null);
    setMoved((m) => ({ ...m, [card.id]: stage }));
    setSaving((s) => new Set(s).add(card.id));
    start(async () => {
      const r = await changeStage({ ...payload, lead: card.id, stage, expected_version: card.stage_version }).catch(() => ({
        ok: false as const,
        code: 'NETWORK',
        error: 'Internet bilan aloqa yo‘q. Qayta urinib ko‘ring.',
      }));
      setSaving((s) => {
        const n = new Set(s);
        n.delete(card.id);
        return n;
      });
      if (!r.ok) {
        setMoved((m) => {
          const n = { ...m };
          delete n[card.id];
          return n;
        });
        if (r.code === 'STALE_STAGE') {
          setForm(null);
          setError(`${card.full_name}: ${r.error}`);
          router.refresh();
        } else if (form) setFormError(r.error);
        else setError(`${card.full_name}: ${r.error}`);
        return;
      }
      setForm(null);
      setNotice(
        r.data?.suggest_close
          ? `${card.full_name} — 5 marta ko‘tarmadi. Kartada “Spam” deb yopish mumkin.`
          : `Saqlandi: ${card.full_name} → ${STAGE_LABEL[stage]}`,
      );
      router.refresh();
    });
  }

  const drop = useEffectEvent((card: KanbanCard, stage: Stage | null) => {
    if (!stage) return;
    const mode = dropMode(card.stage, stage, isAdmin);
    if (mode.kind === 'same') return;
    if (mode.kind === 'blocked') {
      setNotice(null);
      setError(mode.reason);
      return;
    }
    if (mode.kind === 'direct') move(card, stage as Action);
    else {
      setFormError(null);
      setForm({ card, stage: stage as Action });
    }
  });

  // Board position for the bar; a vertical mouse wheel outside the card lists scrolls the board sideways.
  const colCount = view.length;
  useEffect(() => {
    const b = board.current;
    const a = area.current;
    if (!b || !a) return;
    let raf = 0;
    const measure = () => {
      raf = 0;
      const r = b.getBoundingClientRect();
      const visible = [...b.querySelectorAll<HTMLElement>('[data-stage]')]
        .filter((el) => {
          const c = el.getBoundingClientRect();
          return Math.min(c.right, r.right) - Math.max(c.left, r.left) > c.width / 2;
        })
        .map((el) => el.dataset.stage as Stage);
      const start = b.scrollLeft <= 2;
      const end = b.scrollLeft >= b.scrollWidth - b.clientWidth - 2;
      setSeen((p) =>
        p.start === start && p.end === end && p.visible.join() === visible.join() ? p : { visible, start, end },
      );
    };
    const later = () => {
      if (!raf) raf = requestAnimationFrame(measure);
    };
    const onWheel = (e: WheelEvent) => {
      if (e.shiftKey || e.ctrlKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
      if ((e.target as Element).closest('[data-stage-list]')) return;
      const atStart = b.scrollLeft <= 0;
      const atEnd = b.scrollLeft >= b.scrollWidth - b.clientWidth - 1;
      if ((e.deltaY < 0 && atStart) || (e.deltaY > 0 && atEnd)) return;
      e.preventDefault();
      b.scrollLeft += e.deltaY;
    };
    measure();
    // Folding a column changes the board width without a scroll event.
    const ro = new ResizeObserver(later);
    for (const el of b.children) ro.observe(el);
    ro.observe(b);
    b.addEventListener('scroll', later, { passive: true });
    a.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('resize', later);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      b.removeEventListener('scroll', later);
      a.removeEventListener('wheel', onWheel);
      window.removeEventListener('resize', later);
    };
  }, [colCount, folded]);

  /** ‹ › : about one screen of columns at a time. */
  const step = (dir: 1 | -1) => {
    const b = board.current;
    const col = b?.querySelector<HTMLElement>('[data-stage]');
    if (!b || !col) return;
    const w = col.offsetWidth + 12;
    b.scrollBy({ left: dir * Math.max(w, Math.floor(b.clientWidth / w) * w), behavior: 'smooth' });
  };

  /** Mouse: press on an empty part of the board and pull it sideways (touch pans natively). */
  function panStart(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    const t = e.target as HTMLElement;
    if (t.closest('[data-lead], a, button, input, select, textarea')) return;
    // A press on a native scrollbar keeps working as before.
    if (e.nativeEvent.offsetX > t.clientWidth || e.nativeEvent.offsetY > t.clientHeight) return;
    const b = board.current!;
    const x0 = e.clientX;
    const left0 = b.scrollLeft;
    let panning = false;
    e.preventDefault();
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - x0;
      if (!panning && Math.abs(dx) < 4) return;
      panning = true;
      document.body.classList.add('kanban-dragging');
      b.scrollLeft = left0 - dx;
    };
    const up = () => {
      document.body.classList.remove('kanban-dragging');
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }

  // Window listeners for the whole drag: pointer moves, drop, Esc, no page scroll on touch, edge scrolling.
  useEffect(() => {
    let raf = 0;
    const end = () => {
      const s = session.current;
      if (s?.timer) window.clearTimeout(s.timer);
      session.current = null;
      cancelAnimationFrame(raf);
      raf = 0;
      document.body.classList.remove('kanban-dragging');
      setGhost(null);
      setOver(null);
    };
    const activate = (s: Session) => {
      s.active = true;
      suppressClick.current = true;
      // The pressed card keeps focus otherwise; a dialog returning focus to it would scroll the board back.
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      document.body.classList.add('kanban-dragging');
      if (s.touch) navigator.vibrate?.(15);
      setError(null);
      setGhost({ card: s.card, x: s.x, y: s.y, dx: s.dx, dy: s.dy, width: s.width });
      setOver(stageAt(s.x, s.y));
      if (!raf) raf = requestAnimationFrame(tick);
    };
    // Scrolls the board (and the column under the finger) when the pointer is near an edge.
    const tick = () => {
      const s = session.current;
      if (!s?.active) {
        raf = 0;
        return;
      }
      const speed = (d: number) => Math.ceil(((EDGE - Math.max(0, d)) / EDGE) * 22);
      let moved = false;
      const b = board.current;
      if (b) {
        const r = b.getBoundingClientRect();
        if (s.x < r.left + EDGE && b.scrollLeft > 0) {
          b.scrollLeft -= speed(s.x - r.left);
          moved = true;
        } else if (s.x > r.right - EDGE && b.scrollLeft < b.scrollWidth - b.clientWidth) {
          b.scrollLeft += speed(r.right - s.x);
          moved = true;
        }
      }
      const list = document.elementFromPoint(s.x, s.y)?.closest<HTMLElement>('[data-stage-list]');
      if (list) {
        const r = list.getBoundingClientRect();
        if (s.y < r.top + 50 && list.scrollTop > 0) {
          list.scrollTop -= 10;
          moved = true;
        } else if (s.y > r.bottom - 50 && list.scrollTop < list.scrollHeight - list.clientHeight) {
          list.scrollTop += 10;
          moved = true;
        }
      }
      if (s.y > window.innerHeight - 40) window.scrollBy(0, 12);
      else if (s.y < 40) window.scrollBy(0, -12);
      if (moved) setOver(stageAt(s.x, s.y));
      raf = requestAnimationFrame(tick);
    };
    const onMove = (e: PointerEvent) => {
      const s = session.current;
      if (!s || e.pointerId !== s.pointerId) return;
      s.x = e.clientX;
      s.y = e.clientY;
      const dist = Math.hypot(s.x - s.startX, s.y - s.startY);
      if (!s.active) {
        if (s.touch) {
          // The finger moved before the hold: the user is scrolling, not dragging.
          if (dist > TOUCH_SLOP) end();
          return;
        }
        if (dist < MOVE_START) return;
        activate(s);
        return;
      }
      setGhost((g) => (g ? { ...g, x: s.x, y: s.y } : g));
      setOver(stageAt(s.x, s.y));
    };
    const onUp = (e: PointerEvent) => {
      const s = session.current;
      if (!s || e.pointerId !== s.pointerId) return;
      const wasActive = s.active;
      const card = s.card;
      const target = wasActive ? stageAt(e.clientX, e.clientY) : null;
      end();
      if (wasActive) {
        // The click that follows a drag must not open the card.
        window.setTimeout(() => (suppressClick.current = false), 0);
        drop(card, target);
      }
    };
    const onCancel = (e: PointerEvent) => {
      if (session.current && e.pointerId === session.current.pointerId) end();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && session.current?.active) {
        end();
        window.setTimeout(() => (suppressClick.current = false), 0);
      }
    };
    const onTouchMove = (e: TouchEvent) => {
      if (session.current?.active) e.preventDefault();
    };
    begin.current = (s: Session) => {
      session.current = s;
      if (s.touch) s.timer = window.setTimeout(() => session.current === s && activate(s), TOUCH_HOLD_MS);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey);
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => {
      end();
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('touchmove', onTouchMove);
    };
  }, []);

  function pointerDown(e: React.PointerEvent<HTMLElement>, card: KanbanCard) {
    if (e.button !== 0 || session.current || saving.has(card.id)) return;
    // The small buttons on the card (call, copy, Ko‘tarmadi) are pressed, not dragged.
    if ((e.target as Element).closest('[data-action]')) return;
    if (!allowedActions(card.stage, isAdmin).length) return;
    const r = e.currentTarget.getBoundingClientRect();
    const s: Session = {
      card,
      pointerId: e.pointerId,
      touch: e.pointerType !== 'mouse',
      startX: e.clientX,
      startY: e.clientY,
      x: e.clientX,
      y: e.clientY,
      dx: e.clientX - r.left,
      dy: e.clientY - r.top,
      width: r.width,
      active: false,
      timer: null,
    };
    begin.current(s);
  }

  const dragging = ghost?.card;

  return (
    <div className="ajr-kanban flex min-w-0 flex-col gap-1.5">
      {error && (
        <p
          role="alert"
          className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-sm font-semibold text-danger"
        >
          {error}
        </p>
      )}
      {notice && !error && (
        <p
          role="status"
          className="rounded-xl border border-success/40 bg-success/10 px-3 py-2 text-sm font-semibold text-success"
        >
          {notice}
        </p>
      )}
      <div ref={area} className="flex min-w-0 flex-col gap-1.5">
        {view.length > 1 && (
          <div className="sticky top-16 z-20 -mx-1 flex items-center gap-1.5 bg-bg px-1">
            <button
              type="button"
              aria-label="Chapdagi ustunlar"
              title="Chapdagi ustunlar"
              disabled={seen.start}
              onClick={() => step(-1)}
              className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-line bg-card hover:bg-muted disabled:opacity-35"
            >
              <ChevronLeft className="size-4" aria-hidden />
            </button>
            <nav
              aria-label="Ustunlar"
              className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {view.map((col) => {
                const st = stageStyle(col.stage);
                const on = seen.visible.includes(col.stage);
                const mode = dragging ? dropMode(dragging.stage, col.stage, isAdmin) : null;
                const hot = dragging && over === col.stage && mode && mode.kind !== 'same';
                return (
                  <button
                    key={col.stage}
                    type="button"
                    data-jump={col.stage}
                    aria-current={on ? 'true' : undefined}
                    title={
                      dragging
                        ? `“${STAGE_LABEL[col.stage]}” ga qo‘yish`
                        : `“${STAGE_LABEL[col.stage]}” ustuniga o‘tish`
                    }
                    onClick={() => {
                      if (folded.includes(col.stage)) fold(col.stage, false);
                      requestAnimationFrame(() => scrollToStage(board.current, col.stage));
                    }}
                    className={cx(
                      'flex min-h-8 shrink-0 items-center gap-1 rounded-lg border px-2 text-xs font-semibold whitespace-nowrap transition-colors',
                      on ? 'border-primary/50 bg-card text-fg' : 'border-line text-subtle hover:bg-muted hover:text-fg',
                      hot && mode.kind === 'blocked' && 'border-danger ring-2 ring-danger/40',
                      hot && mode.kind !== 'blocked' && 'border-primary bg-primary-soft ring-2 ring-primary/40',
                      dragging && mode?.kind === 'blocked' && 'opacity-45',
                    )}
                  >
                    <span aria-hidden className="size-2 rounded-full" style={{ background: st.dot }} />
                    {STAGE_LABEL[col.stage]}
                    <span className="rounded-full px-1.5 text-[11px]" style={{ background: st.bg, color: st.fg }}>
                      {col.count}
                    </span>
                  </button>
                );
              })}
            </nav>
            <button
              type="button"
              aria-label="O‘ngdagi ustunlar"
              title="O‘ngdagi ustunlar"
              disabled={seen.end}
              onClick={() => step(1)}
              className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-line bg-card hover:bg-muted disabled:opacity-35"
            >
              <ChevronRight className="size-4" aria-hidden />
            </button>
          </div>
        )}
        <div
          ref={board}
          onPointerDown={panStart}
          className="crm-pane-scroll relative flex cursor-grab gap-2.5 overflow-x-auto overscroll-x-contain px-0.5 pb-2"
          data-kanban-board
        >
          {view.map((col) => {
            const st = stageStyle(col.stage);
            const mode = dragging ? dropMode(dragging.stage, col.stage, isAdmin) : null;
            const can = mode?.kind === 'direct' || mode?.kind === 'form';
            const isOver = over === col.stage;
            if (folded.includes(col.stage))
              return (
                <section
                  key={col.stage}
                  aria-label={STAGE_LABEL[col.stage]}
                  data-stage={col.stage}
                  className={cx(
                    'flex w-14 shrink-0 flex-col items-center gap-3 rounded-2xl border border-t-[3px] bg-muted/60 py-3 transition-[opacity,box-shadow] duration-150',
                    isOver && can && 'border-primary bg-primary-soft/40 ring-2 ring-primary/40',
                    isOver && mode?.kind === 'blocked' && 'border-danger ring-2 ring-danger/40',
                    !isOver && 'border-line',
                    dragging && mode?.kind === 'blocked' && 'opacity-45',
                  )}
                  style={{ "--ajr-stage-accent": st.dot, ...(isOver && mode && mode.kind !== 'same' ? {} : { borderTopColor: st.dot }) } as CSSProperties}
                >
                  <button
                    type="button"
                    onClick={() => fold(col.stage, false)}
                    aria-label={`“${STAGE_LABEL[col.stage]}” ustunini ochish`}
                    title="Ustunni ochish"
                    className="flex size-8 items-center justify-center rounded-lg text-subtle hover:bg-card hover:text-fg"
                  >
                    <UnfoldHorizontal className="size-4" aria-hidden />
                  </button>
                  <span
                    className="min-w-6 rounded-full px-1.5 py-0.5 text-center text-xs font-bold"
                    style={{ background: st.bg, color: st.fg }}
                  >
                    {col.count}
                  </span>
                  <span className="text-sm font-bold whitespace-nowrap [writing-mode:vertical-rl]">
                    {STAGE_LABEL[col.stage]}
                  </span>
                </section>
              );
            return (
              <section
                key={col.stage}
                aria-label={STAGE_LABEL[col.stage]}
                data-stage={col.stage}
                className={cx(
                  'ajr-kanban-column flex w-[min(258px,82vw)] shrink-0 flex-col rounded-xl border border-t-2 bg-muted/65 transition-[opacity,box-shadow,background-color] duration-150',
                  isOver && can && 'border-primary bg-primary-soft/40 ring-2 ring-primary/40',
                  isOver && mode?.kind === 'blocked' && 'border-danger ring-2 ring-danger/40',
                  !isOver && 'border-line',
                  dragging && mode?.kind === 'blocked' && 'opacity-45',
                )}
                style={{ "--ajr-stage-accent": st.dot, ...(isOver && mode && mode.kind !== 'same' ? {} : { borderTopColor: st.dot }) } as CSSProperties}
              >
                <header className="ajr-kanban-column-header flex min-h-10 items-center justify-between gap-1.5 rounded-t-xl px-2.5 py-1.5">
                  <span className="flex min-w-0 items-center gap-1.5 text-[13px] font-semibold">
                    <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: st.dot }} />
                    <span className="break-words">{STAGE_LABEL[col.stage]}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1">
                    <span
                      className="min-w-6 rounded-full px-2 py-0.5 text-center text-xs font-bold"
                      style={{ background: st.bg, color: st.fg }}
                    >
                      {col.count}
                    </span>
                    <button
                      type="button"
                      onClick={() => fold(col.stage, true)}
                      aria-label={`“${STAGE_LABEL[col.stage]}” ustunini yig‘ish`}
                      title="Ustunni yig‘ish"
                      className="flex size-6 items-center justify-center rounded-lg text-subtle hover:bg-card hover:text-fg"
                    >
                      <FoldHorizontal className="size-4" aria-hidden />
                    </button>
                  </span>
                </header>
                <ul
                  data-stage-list
                  className="crm-pane-scroll flex max-h-[max(12rem,calc(100dvh-250px))] min-h-14 flex-col gap-1.5 overflow-y-auto overscroll-y-contain px-1.5 pt-0.5 pb-1.5"
                >
                  {isOver && can && dragging?.stage !== col.stage && (
                    <li
                      aria-hidden
                      className="flex h-14 shrink-0 items-center justify-center rounded-xl border-2 border-dashed border-primary/60 text-xs font-semibold text-primary"
                    >
                      Shu yerga qo‘yish
                    </li>
                  )}
                  {col.cards.map((c) => (
                    <li key={c.id} className="shrink-0">
                      <CardButton
                        card={c}
                        now={now}
                        draggable={allowedActions(c.stage, isAdmin).length > 0}
                        lifted={dragging?.id === c.id}
                        saving={saving.has(c.id)}
                        onPointerDown={(e) => pointerDown(e, c)}
                        // A long press on a phone starts a drag, not the browser menu.
                        onContextMenu={(e) => session.current?.touch && e.preventDefault()}
                        onOpen={() => {
                          if (suppressClick.current) return;
                          open(c.id);
                        }}
                        onNoAnswer={
                          dropMode(c.stage, 'no_answer', isAdmin).kind === 'direct' && !saving.has(c.id)
                            ? () => move(c, 'no_answer')
                            : undefined
                        }
                      />
                    </li>
                  ))}
                  {col.count > col.cards.length && (
                    <li className="px-2 py-1 text-xs">
                      <Link href={listHref(col.stage)} className="font-semibold text-primary hover:underline">
                        yana {col.count - col.cards.length} ta — ro‘yxatda ko‘rish
                      </Link>
                    </li>
                  )}
                  {col.count === 0 && !(isOver && can) && (
                    <li className="px-2 py-4 text-center text-xs text-subtle">Bu bosqichda lid yo‘q</li>
                  )}
                </ul>
              </section>
            );
          })}
        </div>
      </div>
      <p className="sr-only">
        Kartochkani boshqa ustunga yoki tepadagi ustun nomiga sudrang (telefonda — bosib turib suring), bosib oching.
        Doskani yonga surish: tepadagi ustun nomlari, ‹ › tugmalari, sarlavha ustida g‘ildirak yoki bo‘sh joydan ushlab
        torting.
        {pending && <span className="ml-2 font-semibold">Saqlanmoqda…</span>}
      </p>

      {ghost && (
        <div
          aria-hidden
          className="pointer-events-none fixed top-0 left-0 z-[60] rounded-xl border border-primary bg-card p-3 shadow-2xl"
          style={{
            width: ghost.width,
            transform: `translate(${ghost.x - ghost.dx}px, ${ghost.y - ghost.dy}px) rotate(2deg)`,
          }}
        >
          <span className="flex items-center gap-2.5">
            <Avatar name={ghost.card.full_name} size={32} />
            <span className="flex min-w-0 flex-col">
              <span className="font-semibold break-words">{ghost.card.full_name}</span>
              <span className="font-mono text-xs text-subtle">{formatPhone(ghost.card.phone)}</span>
            </span>
          </span>
          {over && <span className="mt-2 block text-xs font-semibold text-primary">→ {STAGE_LABEL[over]}</span>}
        </div>
      )}

      {form && (
        <Overlay
          title={`${form.card.full_name} → ${STAGE_LABEL[form.stage]}`}
          onClose={() => !pending && setForm(null)}
        >
          <div className="flex flex-col gap-3">
            <p className="text-sm text-subtle">
              <b className="text-fg">{form.card.full_name}</b> · {formatPhone(form.card.phone)}
              <br />
              {STAGE_LABEL[form.card.stage]} → <b className="text-fg">{STAGE_LABEL[form.stage]}</b>
            </p>
            <StageForm
              stage={form.stage}
              lead={{ product_id: form.card.product_id, address: form.card.address }}
              products={products}
              pending={pending}
              onSubmit={(p) => move(form.card, form.stage, p)}
            />
            {formError && (
              <p role="alert" className="text-sm font-semibold text-danger">
                {formError}
              </p>
            )}
            <div className="flex items-center justify-between gap-2 text-xs">
              <button type="button" className="text-subtle hover:text-fg" onClick={() => setForm(null)}>
                Bekor qilish
              </button>
              <button
                type="button"
                className="font-semibold text-primary hover:underline"
                onClick={() => open(form.card.id)}
              >
                Kartani ochish →
              </button>
            </div>
          </div>
        </Overlay>
      )}
    </div>
  );
}

function CardButton({
  card: c,
  now,
  draggable,
  lifted,
  saving,
  onPointerDown,
  onContextMenu,
  onOpen,
  onNoAnswer,
}: {
  card: KanbanCard;
  now: number;
  draggable: boolean;
  lifted: boolean;
  saving: boolean;
  onPointerDown: (e: React.PointerEvent<HTMLElement>) => void;
  onContextMenu: (e: React.MouseEvent) => void;
  onOpen: () => void;
  /** "Ko‘tarmadi" in one press (only where that move is allowed) */
  onNoAnswer?: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const overdue = !!c.next_due && new Date(c.next_due).getTime() < now;
  const avatarAccent = ['violet', 'blue', 'teal', 'rose'][c.id.charCodeAt(0) % 4];
  const action =
    'pointer-events-auto relative flex size-8 shrink-0 items-center justify-center rounded-md text-subtle hover:bg-primary-soft hover:text-primary-strong lg:size-7';
  return (
    // The whole card opens the lead (a stretched button under the content); the small buttons sit on top.
    <div
      data-lead={c.id}
      onPointerDown={onPointerDown}
      onContextMenu={onContextMenu}
      aria-busy={saving || undefined}
      className={cx(
        'ajr-kanban-card group relative rounded-lg border border-line bg-card transition-[opacity,border-color,box-shadow] select-none [-webkit-touch-callout:none] hover:border-primary/60',
        draggable ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer',
        lifted && 'border-dashed border-primary opacity-40',
        saving && 'opacity-70',
      )}
    >
      <button
        type="button"
        onClick={onOpen}
        aria-label={`${c.full_name} — kartani ochish`}
        className={cx(
          'absolute inset-0 rounded-xl focus-visible:outline-2 focus-visible:outline-primary',
          draggable ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer',
        )}
      />
      <div className="pointer-events-none relative flex flex-col gap-1 px-2 py-1.5">
        <span className="flex items-center gap-2">
          <span data-kanban-avatar={avatarAccent}><Avatar name={c.full_name} size={30} /></span>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="flex items-start gap-1.5">
              <span className="min-w-0 truncate text-[13px] leading-snug font-semibold">{c.full_name}</span>
              {c.is_repeat && (
                <span className="mt-0.5 shrink-0 rounded bg-primary-soft px-1.5 text-[10px] font-semibold text-primary-strong">
                  eski
                </span>
              )}
            </span>
            <span className="text-[11px] tabular-nums whitespace-nowrap text-subtle">{formatPhone(c.phone)}</span>
          </span>
          {saving ? (
            <Loader2 className="size-4 shrink-0 animate-spin text-primary" aria-label="Saqlanmoqda" />
          ) : (
            draggable && <GripVertical className="size-4 shrink-0 text-subtle/50 group-hover:text-subtle" aria-hidden />
          )}
        </span>
        <span className="flex min-w-0 items-center gap-1.5 text-[11px] text-subtle">
          <span className="min-w-0 truncate">{c.product_name ?? c.source_name}</span>
          {c.product_name && <span className="min-w-0 truncate text-subtle/80">· {c.source_name}</span>}
        </span>
        <span className="flex min-w-0 items-center gap-1.5 text-[11px] text-subtle">
          {!c.next_due && !c.order_total && (
            <span className="flex min-w-0 items-center gap-1">
              <Clock className="size-3 shrink-0" aria-hidden />
              <span className="truncate">{date(c.created_at)}, {time(c.created_at)}</span>
            </span>
          )}
          {c.stage === 'no_answer' && c.attempts > 0 && (
            <span className="flex items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-[11px] whitespace-nowrap text-subtle">
              <RotateCcw className="size-3" aria-hidden /> {c.attempts}/5
            </span>
          )}
          {c.next_due && (
            <span
              className={cx(
                'rounded-md px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap',
                overdue ? 'bg-danger/15 text-danger' : 'bg-muted text-subtle',
              )}
            >
              {when(c.next_due, new Date(now))}
            </span>
          )}
          {c.order_total ? (
            <span className="rounded-md bg-success/15 px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap text-success">
              {money(c.order_total)}
            </span>
          ) : null}
        </span>
        <span className="flex min-w-0 items-center gap-1 border-t border-line/80 pt-1">
          <Avatar name={c.owner_name ?? '?'} size={18} />
          <span className={cx('min-w-0 flex-1 truncate text-[11px] font-medium', !c.owner_name && 'text-warning')}>
            {c.owner_name ?? 'Biriktirilmagan'}
          </span>
          <a
            data-action
            href={c.dial}
            className={action}
            aria-label={`${c.full_name}ga qo‘ng‘iroq qilish`}
            title="Qo‘ng‘iroq qilish"
          >
            <Phone className="size-3.5" aria-hidden />
          </a>
          <button
            type="button"
            data-action
            className={cx(action, copied && 'border-success bg-success text-white hover:text-white')}
            aria-label={copied ? 'Nusxalandi' : `${c.full_name} raqamini nusxalash`}
            title="Raqamni nusxalash"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(c.phone);
              } catch {
                // Clipboard blocked: nothing was copied (the number is on the card), so nothing to log.
                return;
              }
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
              void logPhoneCopy(c.id);
            }}
          >
            {copied ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
          </button>
          {onNoAnswer && (
            <button
              type="button"
              data-action
              className={action}
              aria-label={`${c.full_name}: Ko‘tarmadi`}
              title="Ko‘tarmadi"
              onClick={onNoAnswer}
            >
              <PhoneMissed className="size-3.5" aria-hidden />
            </button>
          )}
        </span>
      </div>
    </div>
  );
}
