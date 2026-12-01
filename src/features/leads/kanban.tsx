'use client';
import { ChevronRight, Clock, RotateCcw } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Avatar, cx } from '@/components/ui';
import { date, duration, minutesSince, money, time, when } from '@/lib/format';
import { formatPhone } from '@/lib/phone';
import { STAGE_LABEL, stageStyle, type Stage } from '@/lib/labels';
import { useNow } from '@/lib/use-now';
import { changeStage } from './actions';
import { allowedActions } from './stage-forms';

export interface KanbanCard {
  id: string;
  stage: Stage;
  full_name: string;
  phone: string;
  product_name: string | null;
  source_name: string;
  attempts: number;
  next_due: string | null;
  order_total: number | null;
  is_repeat: boolean;
  owner_name: string | null;
  created_at: string;
}

export function Kanban({
  columns,
  isAdmin,
}: {
  columns: { stage: Stage; count: number; cards: KanbanCard[] }[];
  isAdmin: boolean;
}) {
  const router = useRouter();
  const sp = useSearchParams();
  const now = useNow();
  const [drag, setDrag] = useState<KanbanCard | null>(null);
  const [over, setOver] = useState<Stage | null>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const open = (id: string, act?: Stage) => {
    const p = new URLSearchParams(sp.toString());
    p.delete('view');
    if (act) p.set('do', act);
    router.push(`/lid/${id}${p.size ? `?${p}` : ''}`);
  };

  function drop(stage: Stage) {
    const card = drag;
    setDrag(null);
    setOver(null);
    if (!card || card.stage === stage) return;
    if (stage === 'new' || !allowedActions(card.stage, isAdmin).includes(stage)) {
      setError(`"${STAGE_LABEL[card.stage]}" dan "${STAGE_LABEL[stage]}" ga o‘tkazib bo‘lmaydi`);
      return;
    }
    setError(null);
    // "Ko‘tarmadi" needs nothing else; other stages ask for details in the lead panel.
    if (stage === 'no_answer') {
      start(async () => {
        const r = await changeStage({ lead: card.id, stage: 'no_answer' });
        if (!r.ok) setError(r.error);
        router.refresh();
      });
    } else open(card.id, stage);
  }

  return (
    <div className="flex flex-col gap-2">
      {error && (
        <p role="alert" className="text-sm font-semibold text-danger">
          {error}
        </p>
      )}
      <div className={cx('flex gap-3 overflow-x-auto pb-3', pending && 'opacity-70')}>
        {columns.map((col) => {
          const st = stageStyle(col.stage);
          return (
            <section
              key={col.stage}
              aria-label={STAGE_LABEL[col.stage]}
              onDragOver={(e) => {
                if (!drag) return;
                e.preventDefault();
                setOver(col.stage);
              }}
              onDragLeave={() => setOver((o) => (o === col.stage ? null : o))}
              onDrop={(e) => {
                e.preventDefault();
                drop(col.stage);
              }}
              className={cx(
                'flex w-[290px] shrink-0 flex-col rounded-2xl border border-t-[3px] bg-muted/60',
                over === col.stage ? 'border-primary ring-2 ring-primary/30' : 'border-line',
              )}
              style={over === col.stage ? undefined : { borderTopColor: st.dot }}
            >
              <header className="flex items-center justify-between gap-2 px-3.5 py-3">
                <span className="flex items-center gap-2 text-sm font-bold">
                  <span aria-hidden className="size-2 rounded-full" style={{ background: st.dot }} />
                  {STAGE_LABEL[col.stage]}
                </span>
                <span
                  className="min-w-6 rounded-full px-2 py-0.5 text-center text-xs font-bold"
                  style={{ background: st.bg, color: st.fg }}
                >
                  {col.count}
                </span>
              </header>
              <ul className="flex max-h-[calc(100vh-250px)] min-h-24 flex-col gap-2 overflow-y-auto px-2 pb-2">
                {col.cards.map((c) => {
                  const overdue = c.next_due && new Date(c.next_due).getTime() < now;
                  const age = minutesSince(c.created_at, new Date(now));
                  return (
                    <li key={c.id}>
                      <button
                        type="button"
                        draggable
                        onDragStart={(e) => {
                          setDrag(c);
                          e.dataTransfer.effectAllowed = 'move';
                        }}
                        onDragEnd={() => {
                          setDrag(null);
                          setOver(null);
                        }}
                        onClick={() => open(c.id)}
                        className="group flex w-full cursor-grab flex-col gap-2.5 rounded-xl border border-line bg-card p-3 text-left transition-colors hover:border-primary/60 active:cursor-grabbing"
                      >
                        <span className="flex items-center gap-2.5">
                          <Avatar name={c.full_name} size={36} />
                          <span className="flex min-w-0 flex-1 flex-col">
                            <span className="flex items-center gap-1.5">
                              <span className="truncate font-semibold">{c.full_name}</span>
                              {c.is_repeat && (
                                <span className="shrink-0 rounded bg-primary-soft px-1.5 text-[10px] font-semibold text-primary-strong">
                                  eski
                                </span>
                              )}
                            </span>
                            <span className="font-mono text-xs text-subtle">{formatPhone(c.phone)}</span>
                          </span>
                        </span>
                        <span className="flex items-center gap-1.5 text-xs text-subtle">
                          <Clock className="size-3.5 shrink-0" aria-hidden />
                          {date(c.created_at)}, {time(c.created_at)} ·{' '}
                          {age < 60 * 24 ? `${duration(age)} oldin` : `${Math.floor(age / 1440)} kun oldin`}
                        </span>
                        {(c.product_name ||
                          c.next_due ||
                          c.order_total ||
                          (c.stage === 'no_answer' && c.attempts > 0)) && (
                          <span className="flex flex-wrap gap-1.5">
                            {c.product_name && (
                              <span className="rounded-md bg-muted px-1.5 py-0.5 text-[11px] text-subtle">
                                {c.product_name}
                              </span>
                            )}
                            {c.stage === 'no_answer' && c.attempts > 0 && (
                              <span className="flex items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-[11px] text-subtle">
                                <RotateCcw className="size-3" aria-hidden /> {c.attempts}/5
                              </span>
                            )}
                            {c.next_due && (
                              <span
                                className={cx(
                                  'rounded-md px-1.5 py-0.5 text-[11px] font-semibold',
                                  overdue ? 'bg-danger/15 text-danger' : 'bg-muted text-subtle',
                                )}
                              >
                                {when(c.next_due, new Date(now))}
                              </span>
                            )}
                            {c.order_total ? (
                              <span className="rounded-md bg-success/15 px-1.5 py-0.5 text-[11px] font-semibold text-success">
                                {money(c.order_total)}
                              </span>
                            ) : null}
                          </span>
                        )}
                        <span className="flex items-center gap-2 border-t border-line pt-2">
                          <Avatar name={c.owner_name ?? '?'} size={20} />
                          <span className="min-w-0 flex-1 truncate text-xs font-medium">
                            {c.owner_name ?? 'Biriktirilmagan'}
                          </span>
                          <span className="text-[11px] text-subtle">{c.source_name}</span>
                          <ChevronRight
                            className="size-4 text-subtle transition-transform group-hover:translate-x-0.5"
                            aria-hidden
                          />
                        </span>
                      </button>
                    </li>
                  );
                })}
                {col.count > col.cards.length && (
                  <li className="px-2 py-1 text-xs text-subtle">
                    yana {col.count - col.cards.length} ta — ro‘yxat ko‘rinishida
                  </li>
                )}
                {col.count === 0 && (
                  <li className="px-2 py-6 text-center text-xs text-subtle">Bu bosqichda lid yo‘q</li>
                )}
              </ul>
            </section>
          );
        })}
      </div>
      <p className="text-xs text-subtle">Kartochkani boshqa ustunga sudrang yoki bosib oching.</p>
    </div>
  );
}
