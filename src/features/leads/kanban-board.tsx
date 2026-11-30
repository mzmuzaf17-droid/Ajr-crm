'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Avatar, cx } from '@/components/ui';
import { when } from '@/lib/format';
import { LOST_LABEL, STAGE_LABEL, STAGES, stageStyle, type Stage } from '@/lib/labels';
import { changeStage } from './actions';
import type { LeadRow } from './types';

/**
 * Kanban (spec 7.3, D-29): dragging a card to a column opens that stage's dialog in the lead card.
 * Nothing changes until the dialog is confirmed; "Ko'tarmadi" needs no dialog and is applied directly.
 * Cards in "Buyurtma chiqarildi" cannot be dragged.
 */
export function KanbanBoard({ rows }: { rows: LeadRow[] }) {
  const router = useRouter();
  const [drag, setDrag] = useState<LeadRow | null>(null);
  const [over, setOver] = useState<Stage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function drop(target: Stage) {
    const l = drag;
    setOver(null);
    setDrag(null);
    if (!l || l.stage === target) return;
    if (l.stage === 'ordered' || target === 'new') return;
    if (l.stage === 'lost') {
      router.push(`/lid/${l.id}?etap=reopen`);
      return;
    }
    if (target === 'no_answer') {
      start(async () => {
        const r = await changeStage({ leadId: l.id, to: 'no_answer', version: l.version });
        if (!r.ok) setError(r.error);
        router.refresh();
      });
      return;
    }
    router.push(`/lid/${l.id}?etap=${target}`);
  }

  return (
    <div className="flex flex-col gap-2">
      {error && (
        <p role="alert" className="text-sm font-semibold text-danger">
          {error}
        </p>
      )}
      <p className="text-xs text-subtle">
        Kartochkani boshqa ustunga sudrang: etap oynasi ochiladi. Yopilganlar — oxirgi 7 kun.
      </p>
      <div className={cx('overflow-x-auto pb-2', pending && 'opacity-60')}>
        <div className="flex min-w-max items-start gap-4">
          {STAGES.map((st) => {
            const items = rows.filter((r) => r.stage === st);
            const s = stageStyle(st);
            return (
              <section
                key={st}
                aria-label={STAGE_LABEL[st]}
                onDragOver={(e) => {
                  if (!drag) return;
                  e.preventDefault();
                  setOver(st);
                }}
                onDragLeave={() => setOver((o) => (o === st ? null : o))}
                onDrop={(e) => {
                  e.preventDefault();
                  drop(st);
                }}
                className={cx(
                  'flex w-[260px] flex-col gap-2 rounded-2xl p-1.5 transition-colors',
                  over === st && 'bg-primary-soft ring-2 ring-primary',
                )}
              >
                <h3 className="flex items-center gap-2 rounded-xl bg-primary-soft px-3 py-2 text-[13px] font-bold">
                  <span className="size-3 rounded-full border-2" style={{ borderColor: s.dot }} aria-hidden="true" />
                  {STAGE_LABEL[st]}
                  <span className="ml-auto text-xs font-semibold text-subtle">{items.length}</span>
                </h3>
                {items.map((l) => (
                  <Link
                    key={l.id}
                    href={`/lid/${l.id}`}
                    draggable={l.stage !== 'ordered'}
                    onDragStart={() => setDrag(l)}
                    onDragEnd={() => setDrag(null)}
                    className={cx(
                      'flex flex-col gap-1.5 rounded-[14px] border bg-card px-3.5 py-3 text-fg hover:shadow-md',
                      l.is_red ? 'border-2 border-[#DC2626]' : 'border-line',
                    )}
                  >
                    <span className="flex items-center gap-2">
                      <Avatar name={l.full_name} />
                      <b className="truncate">{l.full_name ?? 'Ismsiz'}</b>
                    </span>
                    <span className="text-xs text-subtle">{l.phone_masked}</span>
                    {(l.items_label || l.product_interest) && (
                      <span className="self-start rounded-md bg-primary-soft px-2 py-0.5 text-[11.5px] font-semibold text-primary-strong">
                        {l.items_label || l.product_interest}
                      </span>
                    )}
                    <span className={cx('text-xs', l.is_red ? 'font-semibold text-danger' : 'text-subtle')}>
                      {l.stage === 'ordered'
                        ? l.order_review === 'confirmed'
                          ? 'Tasdiqlandi'
                          : 'Tasdiq kutilmoqda'
                        : l.stage === 'lost'
                          ? (LOST_LABEL[l.lost_kind ?? 'refused'] ?? '')
                          : l.is_red
                            ? 'Keyingi qadam yo‘q'
                            : l.next_task_at
                              ? when(l.next_task_at)
                              : l.stage === 'new'
                                ? `${l.waiting_minutes ?? 0} daq kutyapti`
                                : ''}
                    </span>
                  </Link>
                ))}
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
