'use client';
import { CircleAlert, Clock, Loader2, Package, Phone, PhoneMissed, Plus, X, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  type CSSProperties,
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from 'react';
import type { ProductOption } from '@/components/app-shell';
import { Overlay } from '@/components/overlay';
import { Toast } from '@/components/toast';
import { cx } from '@/components/ui';
import type { ActionResult } from '@/lib/action';
import { date, faceStyle, initials, time } from '@/lib/format';
import { formatPhone } from '@/lib/phone';
import { LANE_LABEL, stageStyle, type Lane, type LostReason, type Stage } from '@/lib/labels';
import type { Approval, DeliveryState, ReturnReason } from '@/features/delivery/rules';
import { useNow } from '@/lib/use-now';
import { useSessionValue } from '@/lib/use-session-value';
import { changeStage } from './actions';
import { CopyPhone } from './copy-phone';
import { cardStatus } from './kanban-status';
import { LeadOrderWindow } from './order-window';
import { StageForm } from './stage-forms';
import { NEW_LEAD_EVENT } from './new-lead';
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
  order_approval: Approval | null;
  order_delivery: DeliveryState | null;
  order_return_reason: ReturnReason | null;
  /** B1.5: when Uspeshka or Atkaz was marked */
  order_done_at: string | null;
  lane: Lane;
  is_repeat: boolean;
  owner_name: string | null;
  lost_reason: LostReason | null;
  created_at: string;
  stage_changed_at: string;
  /** latest note in one line (or the intake note) */
  last_note: string | null;
  /** MicroSIP / tel: link for the call button */
  dial: string;
}

/** Actual lane positions (the lanes grow a little on a very wide screen). */
function boardStops(board: HTMLElement): number[] {
  const first = board.firstElementChild;
  if (!(first instanceof HTMLElement)) return [0];
  const max = Math.max(0, board.scrollWidth - board.clientWidth);
  return Array.from(board.children, (col) =>
    col instanceof HTMLElement ? Math.min(max, col.offsetLeft - first.offsetLeft) : 0,
  );
}

/** Where each board was left, until the page is reloaded. */
const places = new Map<string, { left: number; tops: Record<string, number> }>();

type Column = { stage: Lane; count: number; cards: KanbanCard[] };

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

/** The lane, the tile of the bottom bar, or (on a phone) the stage button under the pointer. */
const stageAt = (x: number, y: number): Lane | null => {
  const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-drop], [data-stage]');
  return ((el?.dataset.drop ?? el?.dataset.stage) as Lane | undefined) ?? null;
};

/** The ends of the way, always in reach while a card is being dragged. */
const DROP_TILES: { stage: Stage; icon: LucideIcon }[] = [
  { stage: 'confirmed', icon: Package },
  { stage: 'refused', icon: X },
  { stage: 'invalid', icon: CircleAlert },
];

const stageColor = (s: Lane) => ({ '--ajr-stage': stageStyle(s).dot }) as CSSProperties;

function Count({ stage, n }: { stage: Lane; n: number }) {
  return (
    <span
      data-count
      className="h-[21px] min-w-[26px] shrink-0 rounded-[11px] px-[7px] text-center text-[12.5px] leading-[21px] font-semibold tabular-nums"
      style={{
        background: `color-mix(in srgb, ${stageStyle(stage).dot} 18%, transparent)`,
        color: stageStyle(stage).fg,
      }}
    >
      {n}
    </span>
  );
}

export function Kanban({
  boardPath,
  columns,
  isAdmin,
  products,
  showOwner,
}: {
  boardPath: '/lidlar' | '/baza';
  columns: Column[];
  isAdmin: boolean;
  products: ProductOption[];
  /** ROP / admin see who is responsible; an operator's board is all theirs. */
  showOwner: boolean;
}) {
  const router = useRouter();
  const sp = useSearchParams();
  const now = useNow();
  const [ghost, setGhost] = useState<Ghost | null>(null);
  const [over, setOver] = useState<Lane | null>(null);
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

  /** Phones show one stage at a time; the choice is kept while the browser tab is open. */
  const [picked, setPicked] = useSessionValue(`ajr_etap:${boardPath}`);
  const tab = columns.some((c) => c.stage === picked) ? picked : columns[0]?.stage;
  const tabs = useRef<HTMLDivElement>(null);
  useEffect(() => {
    tabs.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, [tab]);

  const board = useRef<HTMLDivElement>(null);
  const panHelpId = useId();
  const pan = useRef<{ x: number; left: number; moved: boolean } | null>(null);
  const suppressPanMenu = useRef(false);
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

  const cardParams = new URLSearchParams(sp.toString());
  cardParams.delete('view');
  const cardHref = (id: string) => `/lid/${id}${cardParams.size ? `?${cardParams}` : ''}`;
  const open = (id: string) => router.push(cardHref(id));

  const listHref = (stage: Lane) => {
    const p = new URLSearchParams(sp.toString());
    p.set('view', 'list');
    p.set('etap', stage);
    return `${boardPath}?${p}`;
  };

  /** Saves the new stage; the card is already in its new column, it goes back if the server refuses. */
  async function saveMove(
    card: KanbanCard,
    stage: Action,
    payload: Record<string, unknown> = {},
  ): Promise<ActionResult> {
    setError(null);
    setNotice(null);
    setMoved((m) => ({ ...m, [card.id]: stage }));
    setSaving((s) => new Set(s).add(card.id));
    const r = await changeStage({ ...payload, lead: card.id, stage, expected_version: card.stage_version }).catch(
      () => ({
        ok: false as const,
        code: 'NETWORK',
        error: 'Internet bilan aloqa yo‘q. Qayta urinib ko‘ring.',
      }),
    );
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
      return r;
    }
    setForm(null);
    setNotice(
      r.data?.suggest_close
        ? `${card.full_name} — 5 marta ko‘tarmadi. Kartada “Spam” deb yopish mumkin.`
        : `Saqlandi: ${card.full_name} → ${LANE_LABEL[stage]}`,
    );
    router.refresh();
    return { ok: true };
  }
  const move = (card: KanbanCard, stage: Action, payload?: Record<string, unknown>) =>
    start(async () => {
      await saveMove(card, stage, payload);
    });

  const drop = useEffectEvent((card: KanbanCard, stage: Lane | null) => {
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

  // The board fills the window below the toolbar, so its scroll bar is always on screen (no page scroll).
  useLayoutEffect(() => {
    const b = board.current;
    if (!b) return;
    const fit = () =>
      b.style.setProperty('--board-top', `${Math.ceil(b.getBoundingClientRect().top + window.scrollY)}px`);
    fit();
    const watch = new ResizeObserver(fit);
    const header = document.querySelector('[data-workspace-header]');
    if (header) watch.observe(header);
    if (b.parentElement?.parentElement) watch.observe(b.parentElement.parentElement);
    window.addEventListener('resize', fit);
    return () => {
      watch.disconnect();
      window.removeEventListener('resize', fit);
    };
  }, []);

  // Back from a card, the board stands where it was left: the lane in view and how far each lane was scrolled.
  useLayoutEffect(() => {
    const b = board.current;
    if (!b) return;
    const lanes = () => Array.from(b.querySelectorAll<HTMLElement>('[data-stage-list]'));
    const key = (list: HTMLElement) => list.closest<HTMLElement>('[data-stage]')?.dataset.stage ?? '';
    const was = places.get(boardPath);
    if (was) {
      b.scrollLeft = was.left;
      for (const list of lanes()) list.scrollTop = was.tops[key(list)] ?? 0;
    }
    const keep = () =>
      void places.set(boardPath, {
        left: b.scrollLeft,
        tops: Object.fromEntries(lanes().map((list) => [key(list), list.scrollTop])),
      });
    b.addEventListener('scroll', keep, { capture: true, passive: true });
    return () => b.removeEventListener('scroll', keep, { capture: true });
  }, [boardPath]);

  // Right-button drag pans the board only. On an overflowing board the right button is reserved for panning.
  useEffect(() => {
    const b = board.current;
    if (!b) return;
    const end = () => {
      const moved = pan.current?.moved;
      const from = b.scrollLeft;
      const closest =
        moved && matchMedia('(min-width: 48rem)').matches
          ? boardStops(b).reduce((best, x) => (Math.abs(x - from) < Math.abs(best - from) ? x : best), 0)
          : null;
      pan.current = null;
      b.removeAttribute('data-panning');
      if (closest !== null) b.scrollLeft = closest;
    };
    const move = (event: MouseEvent) => {
      const p = pan.current;
      if (!p) return;
      if (!(event.buttons & 2)) return end();
      const dx = event.clientX - p.x;
      if (!p.moved && Math.abs(dx) < 5) return;
      p.moved = true;
      suppressPanMenu.current = true;
      b.dataset.panning = '';
      b.scrollLeft = p.left - dx;
    };
    const up = (event: MouseEvent) => {
      if (event.button === 2) end();
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
    window.addEventListener('blur', end);
    return () => {
      end();
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      window.removeEventListener('blur', end);
    };
  }, []);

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
      // Phones: the row of stages goes on under the finger.
      const t = tabs.current;
      const row = t?.getBoundingClientRect();
      if (t && row && s.y > row.top && s.y < row.bottom) {
        if (s.x < row.left + 60) t.scrollLeft -= 8;
        else if (s.x > row.right - 60) t.scrollLeft += 8;
        moved = true;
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
        // The button is still down: the click comes only when it is released, and it must not open the card.
        const released = () => window.setTimeout(() => (suppressClick.current = false), 0);
        window.addEventListener('pointerup', released, { once: true });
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
    if (!allowedActions(card.stage, isAdmin, card.order_delivery).length) return;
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
  /** Whether the card in hand may go to this stage, and whether it is over it now. */
  const target = (stage: Lane) => {
    const mode = dragging ? dropMode(dragging.stage, stage, isAdmin).kind : null;
    const can = mode === 'direct' || mode === 'form';
    return {
      can,
      blocked: mode === 'blocked',
      here: over === stage && can,
      denied: over === stage && mode === 'blocked',
    };
  };

  return (
    <div className="nv flex min-w-0 flex-col text-sm leading-[1.35]">
      {/* Messages float over the board, so the board never jumps. */}
      {error && (
        <Toast key={error} tone="danger" onClose={() => setError(null)}>
          {error}
        </Toast>
      )}
      {notice && !error && (
        <Toast key={notice} onClose={() => setNotice(null)}>
          {notice}
        </Toast>
      )}
      <p id={panHelpId} className="sr-only">
        Kartochkani boshqa ustunga sudrang (telefonda — bosib turib suring), bosib oching. Doskani yonga surish:
        sichqonchaning o‘ng tugmasini bosib torting yoki ← → tugmalari.
      </p>
      <div
        ref={tabs}
        role="group"
        aria-label="Etaplar"
        className="no-scrollbar mb-2 flex gap-1 overflow-x-auto rounded-[22px] bg-n-strip p-1 shadow-n-strip md:hidden"
      >
        {view.map((col) => {
          const t = target(col.stage);
          return (
            <button
              key={col.stage}
              type="button"
              data-drop={col.stage}
              aria-pressed={tab === col.stage}
              onClick={() => setPicked(col.stage)}
              className={cx(
                'flex h-11 flex-none items-center gap-2 rounded-[18px] pr-3 pl-3.5 font-semibold whitespace-nowrap',
                tab === col.stage && 'bg-primary-soft text-primary-strong',
                t.here && 'bg-primary-soft ring-2 ring-primary ring-inset',
                t.blocked && 'opacity-45',
              )}
            >
              <span
                aria-hidden
                className="size-2 shrink-0 rounded-full"
                style={{ background: stageStyle(col.stage).dot }}
              />
              {LANE_LABEL[col.stage]}
              <Count stage={col.stage} n={col.count} />
            </button>
          );
        })}
      </div>
      <div className="relative min-w-0">
        <div
          ref={board}
          role="region"
          aria-label="Kanban ustunlari"
          tabIndex={0}
          aria-describedby={panHelpId}
          onMouseDown={(e) => {
            if (e.button !== 2 || session.current) return;
            suppressPanMenu.current = false;
            if (e.currentTarget.scrollWidth > e.currentTarget.clientWidth)
              pan.current = { x: e.clientX, left: e.currentTarget.scrollLeft, moved: false };
          }}
          onContextMenu={(e) => {
            if (e.button !== 2 || (!pan.current && !suppressPanMenu.current)) return;
            e.preventDefault();
            suppressPanMenu.current = false;
          }}
          onKeyDown={(e) => {
            if (e.target !== e.currentTarget || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
            e.preventDefault();
            const b = e.currentTarget;
            const stops = boardStops(b);
            const x = b.scrollLeft;
            b.scrollLeft =
              e.key === 'ArrowLeft'
                ? (stops.findLast((stop) => stop < x - 2) ?? 0)
                : (stops.find((stop) => stop > x + 2) ?? b.scrollWidth - b.clientWidth);
          }}
          className="ajr-board-scroll relative flex h-[max(20rem,calc(100dvh-var(--board-top,5.5rem)-var(--board-end)))] gap-2.5 overflow-x-auto overflow-y-hidden overscroll-x-contain md:pb-1"
          data-kanban-board
        >
          {view.map((col) => {
            const t = target(col.stage);
            return (
              <section
                key={col.stage}
                aria-label={LANE_LABEL[col.stage]}
                data-stage={col.stage}
                data-tab={tab === col.stage || undefined}
                className={cx(
                  'ajr-kanban-column relative flex min-h-0 flex-col rounded-[18px] bg-lane transition-[opacity,background-color] duration-150 max-md:pt-2',
                  t.here &&
                    'bg-primary-soft after:pointer-events-none after:absolute after:inset-0 after:rounded-[15px] after:border-2 after:border-k-accent',
                  t.blocked && 'opacity-45',
                )}
                style={stageColor(col.stage)}
              >
                <header className="flex h-[42px] flex-none items-center gap-2 pr-2.5 pl-3.5 max-md:hidden">
                  <span
                    aria-hidden
                    className="size-2 shrink-0 rounded-full"
                    style={{ background: stageStyle(col.stage).dot }}
                  />
                  <span className="min-w-0 flex-1 truncate font-semibold">{LANE_LABEL[col.stage]}</span>
                  <Count stage={col.stage} n={col.count} />
                </header>
                {col.stage === 'new' && (
                  <button
                    type="button"
                    data-add-lead
                    onClick={() => window.dispatchEvent(new Event(NEW_LEAD_EVENT))}
                    className="mx-2 mb-2 flex h-10 flex-none items-center justify-center gap-2 rounded-[14px] border border-dashed border-n-field text-[13px] font-semibold text-primary hover:border-transparent hover:bg-n-card hover:shadow-n-card touch:h-11"
                  >
                    <Plus className="size-4" aria-hidden />
                    {boardPath === '/baza' ? 'Bazaga qo‘shish' : 'Yangi lid'}
                  </button>
                )}
                <ul
                  data-stage-list
                  className="no-scrollbar flex min-h-0 flex-1 -mt-1 flex-col gap-2 overflow-y-auto overscroll-y-contain px-2 pt-1 pb-2"
                >
                  {col.cards.map((c) => (
                    <li key={c.id} className="shrink-0">
                      <CardButton
                        card={c}
                        href={cardHref(c.id)}
                        now={now}
                        showOwner={showOwner}
                        draggable={allowedActions(c.stage, isAdmin, c.order_delivery).length > 0}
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
                  {col.count === 0 && (
                    <li className="px-1.5 py-3.5 text-center text-[13px] text-subtle">Hozircha mijoz yo‘q</li>
                  )}
                  {/* The board shows the first cards only; the rest of the column is one click away. */}
                  {col.count > col.cards.length && (
                    <li className="shrink-0">
                      <Link
                        data-more
                        href={listHref(col.stage)}
                        title="Hammasini ro‘yxatda ko‘rish"
                        className="flex h-9 items-center justify-center rounded-[14px] text-[13px] font-semibold text-primary hover:bg-n-card touch:h-11"
                      >
                        Yana {col.count - col.cards.length} ta
                      </Link>
                    </li>
                  )}
                </ul>
              </section>
            );
          })}
        </div>

        {ghost && (
          <div
            data-drop-bar
            aria-hidden
            className="absolute inset-x-0 bottom-2 z-10 grid grid-cols-3 gap-2.5 rounded-[20px] bg-n-strip p-2.5 shadow-n-bar"
          >
            {DROP_TILES.map(({ stage, icon: Icon }) => {
              const t = target(stage);
              return (
                <div
                  key={stage}
                  data-drop={stage}
                  className={cx(
                    'ajr-drop-tile flex h-[58px] items-center justify-center gap-3 rounded-[14px] font-semibold max-md:gap-2',
                    t.here && 'ring-2 ring-primary',
                    !t.can && 'opacity-45',
                  )}
                  style={stageColor(stage)}
                >
                  <span
                    className="flex size-8 shrink-0 items-center justify-center rounded-[10px]"
                    style={{ background: stageStyle(stage).bg, color: stageStyle(stage).fg }}
                  >
                    <Icon className="size-[18px]" />
                  </span>
                  {LANE_LABEL[stage]}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {ghost && (
        <div
          data-ghost
          aria-hidden
          data-late-card={taskLate(ghost.card, now) || undefined}
          className={cx('pointer-events-none fixed top-0 left-0 z-[60]', CARD, 'shadow-n-ghost')}
          style={{
            width: ghost.width,
            transform: `translate(${ghost.x - ghost.dx}px, ${ghost.y - ghost.dy}px) rotate(2deg)`,
          }}
        >
          <CardFace card={ghost.card} now={now} />
        </div>
      )}

      {form?.stage === 'confirmed' && (
        <LeadOrderWindow
          lead={form.card.id}
          products={products}
          onSave={(order) => saveMove(form.card, 'confirmed', { order })}
          onClose={() => setForm(null)}
        />
      )}
      {form && form.stage !== 'confirmed' && (
        <Overlay title={`${form.card.full_name} → ${LANE_LABEL[form.stage]}`} onClose={() => !pending && setForm(null)}>
          <div className="flex flex-col gap-3">
            <p className="text-sm text-subtle">
              <b className="text-fg">{form.card.full_name}</b> · {formatPhone(form.card.phone)}
              <br />
              {LANE_LABEL[form.card.stage]} → <b className="text-fg">{LANE_LABEL[form.stage]}</b>
            </p>
            <StageForm stage={form.stage} pending={pending} onSubmit={(p) => move(form.card, form.stage, p)} />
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

const CARD =
  'flex h-[122px] flex-col rounded-[14px] bg-n-card px-3 pt-[11px] pb-[5px] shadow-n-card touch:h-[134px] touch:pb-0';
/** The visible circle of a quick button; the button around it is 44 px for fingers. */
const DOT = 'flex size-7 items-center justify-center rounded-full';
const HIT = 'pointer-events-auto relative flex size-7 shrink-0 items-center justify-center rounded-full touch:size-11';

/** The call was due and its time has passed (a closed lead or an order is never "late" this way). */
function taskLate(c: KanbanCard, now: number) {
  const s = cardStatus(c, new Date(now));
  return s.kind === 'due' && s.late;
}

/** One look for every lead: who, phone, last words, when to call, call button. The rest is in the hint of the card. */
function CardFace({
  card: c,
  now,
  saving = false,
  onNoAnswer,
}: {
  card: KanbanCard;
  now: number;
  saving?: boolean;
  onNoAnswer?: () => void;
}) {
  const status = cardStatus(c, new Date(now));
  return (
    <>
      <span className="flex items-center gap-2.5">
        <span
          aria-hidden
          className="flex size-9 shrink-0 items-center justify-center rounded-full text-[12.5px] font-semibold"
          style={faceStyle(c.full_name)}
        >
          {initials(c.full_name)}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate leading-[19px] font-semibold">{c.full_name}</span>
          <span className="flex h-[18px] items-center">
            {/* The phone has the whole row: it is never cut. */}
            <span data-phone className="text-[13px] leading-[18px] whitespace-nowrap tabular-nums">
              {formatPhone(c.phone)}
            </span>
            <span className="ajr-on-hover invisible group-focus-within:visible group-hover:visible touch:hidden">
              <CopyPhone
                lead={c.id}
                phone={c.phone}
                name={c.full_name}
                className="pointer-events-auto relative flex size-6 items-center justify-center rounded-full text-subtle hover:text-primary [&_svg]:size-3.5"
              />
            </span>
          </span>
        </span>
        {saving && <Loader2 className="size-4 shrink-0 animate-spin text-primary" aria-label="Saqlanmoqda" />}
      </span>
      <span
        data-last-note={c.last_note && !status.line ? '' : undefined}
        data-sum={status.line && c.order_total ? '' : undefined}
        className="mt-[5px] truncate text-[13px] leading-[19px] text-subtle"
      >
        {status.line ?? c.last_note ?? 'Izoh yo‘q'}
      </span>
      <span className="mt-auto flex h-[35px] items-center border-t border-line pt-1 touch:h-[47px] touch:pt-0">
        <span
          data-due={status.kind === 'due' ? status.tone : undefined}
          data-no-task={status.kind === 'none' ? '' : undefined}
          title={status.title}
          className="flex min-w-0 flex-1 items-center gap-[5px] text-[13px] font-medium whitespace-nowrap text-subtle tabular-nums"
        >
          <span className="ajr-card-due flex min-w-0 items-center gap-[5px]">
            {status.late ? (
              <CircleAlert className="size-3.5 shrink-0 text-danger" role="img" aria-label="Kechikkan" />
            ) : (
              <Clock className="size-3.5 shrink-0" aria-hidden />
            )}
            <span className="truncate">{status.label}</span>
          </span>
        </span>
        {/* "Ko‘tarmadi" comes with the mouse or the keyboard; under a finger it is always there. */}
        {onNoAnswer && (
          <button
            type="button"
            data-action
            className={cx(HIT, 'ajr-on-hover invisible group-focus-within:visible group-hover:visible touch:visible')}
            aria-label={`${c.full_name}: Ko‘tarmadi`}
            title="Ko‘tarmadi"
            onClick={onNoAnswer}
          >
            <span className={cx(DOT, 'text-subtle hover:bg-primary-soft hover:text-primary-strong')}>
              <PhoneMissed className="size-[15px]" aria-hidden />
            </span>
          </button>
        )}
        <a
          data-action
          href={c.dial}
          className={cx(HIT, 'touch:-mr-1')}
          aria-label={`${c.full_name}ga qo‘ng‘iroq qilish`}
          title="Qo‘ng‘iroq qilish"
        >
          <span className={cx(DOT, 'bg-muted text-primary hover:bg-primary-soft touch:size-9')}>
            <Phone className="size-3.5 touch:size-4" aria-hidden />
          </span>
        </a>
      </span>
    </>
  );
}

function CardButton({
  card: c,
  href,
  now,
  draggable,
  lifted,
  saving,
  onPointerDown,
  onContextMenu,
  onOpen,
  onNoAnswer,
  showOwner,
}: {
  card: KanbanCard;
  /** the page it opens: fetched while the mouse is over the card */
  href: string;
  now: number;
  showOwner: boolean;
  draggable: boolean;
  lifted: boolean;
  saving: boolean;
  onPointerDown: (e: React.PointerEvent<HTMLElement>) => void;
  onContextMenu: (e: React.MouseEvent) => void;
  onOpen: () => void;
  /** "Ko‘tarmadi" in one press (only where that move is allowed) */
  onNoAnswer?: () => void;
}) {
  const status = cardStatus(c, new Date(now));
  // Everything that is not on the face of the card (operators asked for one calm look) is said on hover.
  const hint = [
    showOwner && `Mas’ul: ${c.owner_name ?? 'biriktirilmagan'}`,
    c.is_repeat && 'Eski mijoz',
    c.product_name && `Mahsulot: ${c.product_name}`,
    `Manba: ${c.source_name}`,
    status.title,
    c.stage === 'no_answer' && c.attempts > 0 && `Urinish: ${c.attempts}/5`,
    `Kelgan: ${date(c.created_at)}, ${time(c.created_at)}`,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    // The whole card opens the lead (a stretched button under the content); the small buttons sit on top.
    <div
      data-lead={c.id}
      data-late-card={taskLate(c, now) || undefined}
      data-page-href={href}
      onPointerDown={onPointerDown}
      onContextMenu={onContextMenu}
      aria-busy={saving || undefined}
      title={hint}
      className={cx(
        'ajr-card group relative cursor-default select-none [-webkit-touch-callout:none]',
        CARD,
        draggable && 'active:cursor-grabbing',
        lifted ? 'opacity-40' : saving && 'opacity-70',
      )}
    >
      <button
        type="button"
        onClick={onOpen}
        aria-label={`${c.full_name} — kartani ochish. ${hint}`}
        className="absolute inset-0 cursor-[inherit] rounded-[14px] focus-visible:outline-2 dark:group-hover:bg-muted focus-visible:outline-primary"
      />
      <span className="pointer-events-none relative flex min-h-0 flex-1 flex-col">
        <CardFace card={c} now={now} saving={saving} onNoAnswer={onNoAnswer} />
      </span>
    </div>
  );
}
