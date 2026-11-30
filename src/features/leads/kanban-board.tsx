'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Avatar, cx } from '@/components/ui';
import { duration, minutesSince, money, when } from '@/lib/format';
import { LOST_LABEL, STAGE_LABEL, STAGES, stageStyle, type Stage } from '@/lib/labels';
import { useNow } from '@/lib/use-now';
import { changeStage, undoStageChange } from './actions';
import { TagChips } from './tag-chips';
import type { LeadRow } from './types';

/** Count and money per column over the whole filter (AC-103). */
export type ColumnTotals = Partial<Record<Stage, { n: number; sum: number }>>;

/**
 * Kanban (spec 7.3, D-29): dragging a card to a column opens that stage's dialog in the lead card.
 * Nothing changes until the dialog is confirmed; "Ko'tarmadi" needs no dialog and is applied directly.
 * Cards in "Buyurtma chiqarildi" cannot be dragged.
 */
export function KanbanBoard({ rows, totals, from }: { rows: LeadRow[]; totals: ColumnTotals; from: string }) {
  const back = `from=${encodeURIComponent(from)}`;
  const router = useRouter();
  const [drag, setDrag] = useState<LeadRow | null>(null);
  const [over, setOver] = useState<Stage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  // "↩ Qaytarish" for a direct drop on "Ko'tarmadi" (S22, AC-141).
  const [undo, setUndo] = useState<{ id: string; name: string; at: number } | null>(null);
  const now = useNow(1000);
  const left = undo ? 30 - Math.floor((now - undo.at) / 1000) : 0;

  function drop(target: Stage) {
    const l = drag;
    setOver(null);
    setDrag(null);
    if (!l || l.stage === target) return;
    if (l.stage === 'ordered' || target === 'new') return;
    if (l.stage === 'lost') {
      router.push(`/lid/${l.id}?etap=reopen&${back}`);
      return;
    }
    if (target === 'no_answer') {
      start(async () => {
        const r = await changeStage({ leadId: l.id, to: 'no_answer', version: l.version });
        if (!r.ok) setError(r.error);
        else setUndo({ id: l.id, name: l.full_name ?? 'Ismsiz', at: Date.now() });
        router.refresh();
      });
      return;
    }
    router.push(`/lid/${l.id}?etap=${target}&${back}`);
  }

  return (
    <div className="flex flex-col gap-2">
      {error && (
        <p role="alert" className="text-sm font-semibold text-danger">
          {error}
        </p>
      )}
      {undo && left > 0 && left <= 30 && (
        <div role="status" className="fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-2xl bg-sidebar px-4 py-3 text-sm text-white shadow-2xl">
          <span>{undo.name} «Ko‘tarmadi» etapiga o‘tkazildi</span>
          <button
            type="button"
            disabled={pending}
            className="rounded-lg bg-white/15 px-3 py-1.5 font-semibold hover:bg-white/25"
            onClick={() =>
              start(async () => {
                const r = await undoStageChange(undo.id);
                setUndo(null);
                if (!r.ok) setError(r.error);
                router.refresh();
              })
            }
          >
            ↩ Qaytarish · {left}
          </button>
        </div>
      )}
      <p className="text-xs text-subtle">
        Kartochkani boshqa ustunga sudrang: etap oynasi ochiladi. Yopilganlar — oxirgi 7 kun.
      </p>
      <div className={cx('overflow-x-auto pb-2', pending && 'opacity-60')}>
        <div className="flex min-w-max items-start gap-4">
          {STAGES.map((st) => {
            const items = rows.filter((r) => r.stage === st);
            const s = stageStyle(st);
            const t = totals[st] ?? { n: items.length, sum: 0 };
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
                <header className="rounded-xl bg-primary-soft px-3 py-2">
                  <h3 className="flex items-center gap-2 text-[13px] font-bold">
                    <span className="size-3 rounded-full border-2" style={{ borderColor: s.dot }} aria-hidden="true" />
                    {STAGE_LABEL[st]}
                    <span className="ml-auto text-xs font-semibold text-subtle" data-testid="column-count">
                      {t.n}
                    </span>
                  </h3>
                  {st !== 'lost' && (
                    <p className={cx('mt-0.5 pl-5 text-xs tabular-nums', t.sum > 0 ? 'font-semibold text-money' : 'text-subtle')} data-testid="column-sum">
                      {money(t.sum)}
                    </p>
                  )}
                </header>
                {items.map((l) => (
                  <Link
                    key={l.id}
                    href={`/lid/${l.id}?${back}`}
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
                    <TagChips tags={l.tags} />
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
                    {l.stage !== 'new' && (
                      <span className="text-[11.5px] text-subtle" title="Shu etapda turgan vaqt">
                        Etapda: {duration(minutesSince(l.stage_changed_at))}
                      </span>
                    )}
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
