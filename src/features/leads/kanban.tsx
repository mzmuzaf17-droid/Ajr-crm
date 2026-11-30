'use client';
import { Clock, RotateCcw } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, useTransition } from 'react';
import { cx } from '@/components/ui';
import { money, when } from '@/lib/format';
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
                'flex w-[272px] shrink-0 flex-col rounded-2xl border bg-muted',
                over === col.stage ? 'border-primary ring-2 ring-primary/30' : 'border-line',
              )}
            >
              <header className="flex items-center justify-between gap-2 px-3 py-2.5">
                <span className="flex items-center gap-2 text-sm font-bold">
                  <span aria-hidden className="size-2 rounded-full" style={{ background: st.dot }} />
                  {STAGE_LABEL[col.stage]}
                </span>
                <span className="rounded-full bg-card px-2 text-xs font-semibold text-subtle">{col.count}</span>
              </header>
              <ul className="flex max-h-[calc(100vh-260px)] min-h-24 flex-col gap-2 overflow-y-auto px-2 pb-2">
                {col.cards.map((c) => {
                  const overdue = c.next_due && new Date(c.next_due).getTime() < now;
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
                        className={cx(
                          'flex w-full cursor-grab flex-col gap-1 rounded-xl border bg-card p-3 text-left shadow-sm hover:border-primary active:cursor-grabbing',
                          overdue ? 'border-[#FCA5A5]' : 'border-line',
                        )}
                      >
                        <span className="flex items-start justify-between gap-2">
                          <span className="font-semibold">{c.full_name}</span>
                          {c.is_repeat && (
                            <span className="rounded bg-primary-soft px-1.5 text-[11px] font-semibold text-primary-strong">
                              eski
                            </span>
                          )}
                        </span>
                        <span className="font-mono text-xs">{formatPhone(c.phone)}</span>
                        <span className="text-xs text-subtle">
                          {c.product_name ?? 'Mahsulot tanlanmagan'} · {c.source_name}
                        </span>
                        {c.next_due && (
                          <span
                            className={cx(
                              'flex items-center gap-1 text-xs font-semibold',
                              overdue ? 'text-danger' : 'text-subtle',
                            )}
                          >
                            <Clock className="size-3.5" aria-hidden /> {when(c.next_due, new Date(now))}
                          </span>
                        )}
                        {c.attempts > 0 && c.stage === 'no_answer' && (
                          <span className="flex items-center gap-1 text-xs text-subtle">
                            <RotateCcw className="size-3.5" aria-hidden /> {c.attempts} urinish
                          </span>
                        )}
                        {c.order_total ? (
                          <span className="text-xs font-semibold text-success">{money(c.order_total)}</span>
                        ) : null}
                      </button>
                    </li>
                  );
                })}
                {col.count > col.cards.length && (
                  <li className="px-2 py-1 text-xs text-subtle">
                    yana {col.count - col.cards.length} ta — ro‘yxat ko‘rinishida
                  </li>
                )}
                {col.count === 0 && <li className="px-2 py-4 text-center text-xs text-subtle">Bo‘sh</li>}
              </ul>
            </section>
          );
        })}
      </div>
      <p className="text-xs text-subtle">
        Kartochkani boshqa ustunga sudrang yoki bosib oching. Yopilgan ustunlarda oxirgi 7 kun ko‘rinadi.
      </p>
    </div>
  );
}
