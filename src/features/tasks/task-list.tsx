'use client';
import { Check, Clock } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Button, Select, cx } from '@/components/ui';
import { DateField } from '@/components/date-field';
import { completeTask, moveTask } from '@/features/leads/actions';
import { addDays, timeSlots } from '@/lib/calendar';
import { fromLocal, localDateISO, when } from '@/lib/format';
import { TASK_LABEL, type TaskKind } from '@/lib/labels';

export interface TaskRow {
  id: string;
  kind: TaskKind;
  due_at: Date;
  note: string | null;
  lead_id: string;
  full_name: string | null;
  phone_masked: string;
}

/** A task with "Bajarildi" and "Ko‘chirish" (S23, AC-153); the database keeps the rules. */
export function TaskItem({ t, late, shift }: { t: TaskRow; late?: boolean; shift: { start: string; end: string } }) {
  const router = useRouter();
  const [moving, setMoving] = useState(false);
  const [day, setDay] = useState(addDays(localDateISO(), 1));
  const [time, setTime] = useState(shift.start);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, done?: () => void) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) return setError(r.error ?? 'Xatolik yuz berdi');
      done?.();
      router.refresh();
    });

  return (
    <li className="flex flex-col gap-2 px-5 py-3" data-testid="task">
      <div className="flex flex-wrap items-center gap-3">
        <span className={cx('flex w-36 items-center gap-1.5 text-sm font-semibold tabular-nums', late && 'text-danger')}>
          <Clock size={14} aria-hidden="true" /> {when(t.due_at)}
        </span>
        <span className="rounded-full bg-primary-soft px-2 py-0.5 text-xs font-semibold text-primary-strong">{TASK_LABEL[t.kind]}</span>
        <Link href={`/lid/${t.lead_id}`} className="min-w-40 flex-1 truncate font-semibold hover:underline">
          {t.full_name ?? 'Ismsiz'}
          <span className="ml-2 text-sm font-normal text-subtle">{t.note ?? t.phone_masked}</span>
        </Link>
        <Button variant="ghost" size="sm" disabled={pending} onClick={() => setMoving((v) => !v)} aria-expanded={moving}>
          Ko‘chirish
        </Button>
        <Button variant="soft" size="sm" disabled={pending} onClick={() => run(() => completeTask(t.id, t.lead_id))}>
          <Check size={15} aria-hidden="true" /> Bajarildi
        </Button>
      </div>
      {moving && (
        <div className="flex flex-wrap items-end gap-2 rounded-xl bg-muted p-3">
          <div className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-subtle">Kun</span>
            <DateField value={day} onChange={setDay} min={localDateISO()} clearable={false} aria-label="Yangi kun" className="w-44" />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor={`time-${t.id}`} className="text-xs font-semibold text-subtle">
              Soat
            </label>
            <Select id={`time-${t.id}`} value={time} onChange={(e) => setTime(e.target.value)} className="w-28">
              {timeSlots(shift.start, shift.end).map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Select>
          </div>
          <Button size="sm" disabled={pending || !day} onClick={() => run(() => moveTask(t.id, t.lead_id, fromLocal(day, time).toISOString()), () => setMoving(false))}>
            Ko‘chirishni saqlash
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setMoving(false)}>
            Bekor qilish
          </Button>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm font-semibold text-danger">
          {error}
        </p>
      )}
    </li>
  );
}
