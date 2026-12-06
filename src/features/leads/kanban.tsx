'use client';
import { Check, Copy, Loader2, MessageSquareText, Phone, PhoneMissed } from 'lucide-react';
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
import { Avatar, cx } from '@/components/ui';
import { date, time } from '@/lib/format';
import { formatPhone } from '@/lib/phone';
import { STAGE_LABEL, stageStyle, type LostReason, type Stage } from '@/lib/labels';
import { useNow } from '@/lib/use-now';
import { changeStage, logPhoneCopy } from './actions';
import { cardStatus } from './kanban-status';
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
  lost_reason: LostReason | null;
  created_at: string;
  /** latest note in one line (or the intake note) */
  last_note: string | null;
  /** MicroSIP / tel: link for the call button */
  dial: string;
}

/** Actual lane positions, both for responsive desktop columns and the narrower touch view. */
function boardStops(board: HTMLElement): number[] {
  const first = board.firstElementChild;
  if (!(first instanceof HTMLElement)) return [0];
  const max = Math.max(0, board.scrollWidth - board.clientWidth);
  return Array.from(board.children, (col) =>
    col instanceof HTMLElement ? Math.min(max, col.offsetLeft - first.offsetLeft) : 0,
  );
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

const stageAt = (x: number, y: number): Stage | null => {
  const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-stage]');
  return (el?.dataset.stage as Stage | undefined) ?? null;
};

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

  // The board fills the window below the toolbar, so its scroll bar is always on screen (no page scroll).
  useLayoutEffect(() => {
    const b = board.current;
    if (!b) return;
    const fit = () => b.style.setProperty('--board-top', `${Math.ceil(b.getBoundingClientRect().top + window.scrollY)}px`);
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

  // Right-button drag pans the board only. On an overflowing board the right button is reserved for panning.
  useEffect(() => {
    const b = board.current;
    if (!b) return;
    const end = () => {
      const moved = pan.current?.moved;
      const from = b.scrollLeft;
      const closest = moved && matchMedia('(min-width: 64rem)').matches
        ? boardStops(b).reduce((best, x) => Math.abs(x - from) < Math.abs(best - from) ? x : best, 0)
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
      <div className="min-w-0">
        <p id={panHelpId} className="sr-only">
          Yon tomonga surish: sichqonchaning o‘ng tugmasini bosib torting yoki yo‘nalish tugmalaridan foydalaning.
        </p>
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
            b.scrollLeft = e.key === 'ArrowLeft'
              ? stops.findLast((stop) => stop < x - 2) ?? 0
              : stops.find((stop) => stop > x + 2) ?? b.scrollWidth - b.clientWidth;
          }}
          className="ajr-board-scroll relative flex h-[max(20rem,calc(100dvh-var(--board-top,7rem)-0.5rem))] gap-2.5 overflow-x-auto overflow-y-hidden overscroll-x-contain px-0.5 pb-1.5"
          data-kanban-board
        >
          {view.map((col) => {
            const st = stageStyle(col.stage);
            const mode = dragging ? dropMode(dragging.stage, col.stage, isAdmin) : null;
            const can = mode?.kind === 'direct' || mode?.kind === 'form';
            const isOver = over === col.stage;
            return (
              <section
                key={col.stage}
                aria-label={STAGE_LABEL[col.stage]}
                data-stage={col.stage}
                className={cx(
                  'ajr-kanban-column flex min-h-0 w-[min(258px,82vw)] shrink-0 flex-col rounded-xl border border-t-2 bg-muted/65 transition-[opacity,box-shadow,background-color] duration-150',
                  isOver && can && 'border-primary bg-primary-soft/40 ring-2 ring-primary/40',
                  isOver && mode?.kind === 'blocked' && 'border-danger ring-2 ring-danger/40',
                  !isOver && 'border-line',
                  dragging && mode?.kind === 'blocked' && 'opacity-45',
                )}
                style={
                  {
                    '--ajr-stage-accent': st.dot,
                    ...(isOver && mode && mode.kind !== 'same' ? {} : { borderTopColor: 'var(--ajr-lane-line, var(--ajr-stage-accent))' }),
                  } as CSSProperties
                }
              >
                <header className="ajr-kanban-column-header flex min-h-10 items-center justify-between gap-1.5 rounded-t-xl px-2.5 py-1.5">
                  <span className="flex min-w-0 items-center gap-1.5 text-[13px] font-semibold">
                    <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: st.dot }} />
                    <span className="break-words">{STAGE_LABEL[col.stage]}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1">
                    <span
                      data-count
                      className="min-w-6 rounded-full px-2 py-0.5 text-center text-xs font-bold"
                      style={{ background: st.bg, color: st.fg }}
                    >
                      {col.count}
                    </span>
                  </span>
                </header>
                <ul
                  data-stage-list
                  className="crm-pane-scroll flex min-h-14 flex-1 flex-col gap-1.5 overflow-y-auto overscroll-y-contain px-1.5 pt-0.5 pb-1.5"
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
                        showOwner={showOwner}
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
                  {col.count === 0 && !(isOver && can) && (
                    <li className="px-2 py-4 text-center text-xs text-subtle">Bu bosqichda lid yo‘q</li>
                  )}
                </ul>
                {/* The board shows the first cards only; the rest of the column is one click away. */}
                {col.count > col.cards.length && (
                  <Link
                    data-more
                    href={listHref(col.stage)}
                    className="mx-1.5 mb-1.5 flex min-h-8 shrink-0 items-center justify-center rounded-lg border border-dashed border-line bg-card px-2 text-xs font-semibold text-primary hover:border-primary hover:underline"
                  >
                    yana {col.count - col.cards.length} ta — ro‘yxatda ko‘rish
                  </Link>
                )}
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
  showOwner,
}: {
  card: KanbanCard;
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
  const [copied, setCopied] = useState(false);
  const status = cardStatus(c, new Date(now));
  const avatarAccent = ['violet', 'blue', 'teal', 'rose'][c.id.charCodeAt(0) % 4];
  // Product, source and attempts are kept off the card face (operators asked for a calm card); they show on hover.
  const hint = [
    c.product_name && `Mahsulot: ${c.product_name}`,
    `Manba: ${c.source_name}`,
    status.kind === 'due' && status.title,
    c.stage === 'no_answer' && c.attempts > 0 && `Urinish: ${c.attempts}/5`,
    `Kelgan: ${date(c.created_at)}, ${time(c.created_at)}`,
  ]
    .filter(Boolean)
    .join(' · ');
  const action =
    'pointer-events-auto relative flex size-8 shrink-0 items-center justify-center rounded-md text-subtle hover:bg-primary-soft hover:text-primary-strong';
  const chip = 'shrink-0 rounded-md px-1.5 py-0.5 text-xs font-semibold whitespace-nowrap';
  return (
    // The whole card opens the lead (a stretched button under the content); the small buttons sit on top.
    <div
      data-lead={c.id}
      onPointerDown={onPointerDown}
      onContextMenu={onContextMenu}
      aria-busy={saving || undefined}
      title={hint}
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
        aria-label={`${c.full_name} — kartani ochish. ${hint}`}
        className={cx(
          'absolute inset-0 rounded-lg focus-visible:outline-2 focus-visible:outline-primary',
          draggable ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer',
        )}
      />
      <div className="pointer-events-none relative flex flex-col gap-1.5 px-2.5 py-2">
        <span className="flex items-start gap-2">
          <span data-kanban-avatar={avatarAccent} className="mt-0.5">
            <Avatar name={c.full_name} size={30} />
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="flex items-start gap-1.5">
              <span className="line-clamp-2 min-w-0 text-sm leading-snug font-semibold break-words">{c.full_name}</span>
              {c.is_repeat && (
                <span className="mt-0.5 shrink-0 rounded bg-primary-soft px-1.5 text-xs font-semibold text-primary-strong">
                  eski
                </span>
              )}
            </span>
            {/* The phone has the whole row: it is never cut. */}
            <span data-phone className="block text-[13px] tabular-nums whitespace-nowrap text-subtle">
              {formatPhone(c.phone)}
            </span>
          </span>
          {saving && <Loader2 className="size-4 shrink-0 animate-spin text-primary" aria-label="Saqlanmoqda" />}
        </span>
        {!c.last_note && (
          <span className="ajr-workspace-card-meta hidden truncate text-xs text-subtle" title={[c.product_name, c.source_name].filter(Boolean).join(' · ')}>
            {[c.product_name, c.source_name].filter(Boolean).join(' · ')}
          </span>
        )}
        {c.last_note && (
          <span className="flex min-w-0 items-start gap-1.5 text-xs leading-snug text-subtle">
            <MessageSquareText className="mt-px size-3.5 shrink-0 opacity-70" aria-hidden />
            <span data-last-note className="line-clamp-2 min-w-0 break-words">
              {c.last_note}
            </span>
          </span>
        )}
        {/* Bottom row: when to call next (or the sum / reason of a closed lead), who is responsible (ROP / admin),
            and the quick buttons. */}
        <span className="relative flex min-h-8 min-w-0 items-center gap-1.5 border-t border-line/70 pt-1.5">
          {status.kind === 'due' ? (
            <span
              data-due={status.tone}
              className={cx(
                chip,
                'tabular-nums',
                status.tone === 'overdue' && 'bg-danger/15 text-danger',
                status.tone === 'today' && 'bg-warning/15 text-warning',
                status.tone === 'later' && 'bg-muted text-subtle',
              )}
              title={status.title}
            >
              {status.label}
            </span>
          ) : status.kind === 'money' ? (
            <span data-sum className={cx(chip, 'bg-success/15 text-success')}>
              {status.label}
            </span>
          ) : status.label ? (
            <span className={cx(chip, 'min-w-0 truncate bg-muted text-subtle')}>{status.label}</span>
          ) : null}
          {showOwner && (
            <span data-owner className="flex min-w-0 flex-1 items-center gap-1.5">
              <Avatar name={c.owner_name ?? '?'} size={20} />
              <span className={cx('min-w-0 truncate text-xs font-medium', !c.owner_name && 'text-warning')}>
                {c.owner_name ?? 'Biriktirilmagan'}
              </span>
            </span>
          )}
          {/* Quick buttons appear on hover or keyboard focus; on touch screens they are always shown. */}
          <span className="ml-auto flex shrink-0 items-center gap-0.5 rounded-md bg-card [@media(hover:hover)]:invisible [@media(hover:hover)]:absolute [@media(hover:hover)]:right-0 [@media(hover:hover)]:-bottom-1 [@media(hover:hover)]:pl-1 [@media(hover:hover)]:group-focus-within:visible [@media(hover:hover)]:group-hover:visible">
            <a
              data-action
              href={c.dial}
              className={action}
              aria-label={`${c.full_name}ga qo‘ng‘iroq qilish`}
              title="Qo‘ng‘iroq qilish"
            >
              <Phone className="size-4" aria-hidden />
            </a>
            <button
              type="button"
              data-action
              className={cx(action, copied && 'bg-success-solid text-success-solid-fg hover:bg-success-solid hover:text-success-solid-fg')}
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
              {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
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
                <PhoneMissed className="size-4" aria-hidden />
              </button>
            )}
          </span>
        </span>
      </div>
    </div>
  );
}
