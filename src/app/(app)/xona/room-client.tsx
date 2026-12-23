'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Button, cx, Input } from '@/components/ui';
import { setPlan, setWorkdays } from '@/features/room/actions';
import { localDateISO, money } from '@/lib/format';

export interface OperatorRow {
  id: string;
  name: string;
  plan: number;
  nextPlan: number;
  sold: number;
  soldToday: number;
  todayNeeded: number;
  progress: number | null;
  openLeads: number;
  overdue: number;
  orders: number;
  remaining: number;
}

const DAYS = ['Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh', 'Ya'];

function monthStart(offset: number): string {
  const today = localDateISO();
  const [y, m] = today.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + offset, 1));
  return d.toISOString().slice(0, 10);
}

export function RoomClient({ roomId, workdays, rows }: { roomId: string; workdays: number[]; rows: OperatorRow[] }) {
  const router = useRouter();
  const [days, setDays] = useState<number[]>(workdays);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const done = (r: { ok: boolean; error?: string }, text: string) => {
    setMsg(r.ok ? { ok: true, text } : { ok: false, text: r.error ?? 'Xatolik' });
    if (r.ok) router.refresh();
  };

  return (
    <div className="flex flex-col gap-4 px-5 pb-5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold">Ish kunlari:</span>
        {DAYS.map((d, i) => {
          const n = i + 1;
          const on = days.includes(n);
          return (
            <button
              key={d}
              type="button"
              aria-pressed={on}
              onClick={() => setDays(on ? days.filter((x) => x !== n) : [...days, n].sort())}
              className={cx(
                'min-h-9 min-w-10 rounded-full border px-2 text-sm font-semibold',
                on ? 'border-primary bg-primary-soft text-primary-strong' : 'border-line text-subtle',
              )}
            >
              {d}
            </button>
          );
        })}
        <Button
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={() => start(async () => done(await setWorkdays(roomId, days), 'Ish kunlari saqlandi'))}
        >
          Saqlash
        </Button>
        <span className="text-xs text-subtle">Kunlik reja faqat ish kunlariga bo‘linadi.</span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[860px] text-sm">
          <thead className="border-y border-line bg-muted text-left text-xs text-subtle">
            <tr>
              <th className="px-3 py-2 font-semibold">Operator</th>
              <th className="px-3 py-2 font-semibold">Reja (shu oy)</th>
              <th className="px-3 py-2 font-semibold">Sotildi</th>
              <th className="px-3 py-2 font-semibold">Bugun kerak</th>
              <th className="px-3 py-2 font-semibold">Ochiq lid</th>
              <th className="px-3 py-2 font-semibold">Kechikkan</th>
              <th className="px-3 py-2 font-semibold">Keyingi oy rejasi</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="px-3 py-6 text-center text-subtle">
                  Bu xonada operator yo‘q. Admin “Sozlamalar”da operatorga xona biriktiradi.
                </td>
              </tr>
            )}
            {rows.map((r) => (
              <tr key={r.id} className="border-b border-line last:border-0">
                <td className="px-3 py-2 font-semibold break-words">{r.name}</td>
                <td className="px-3 py-2">
                  <PlanInput
                    label={`${r.name}: shu oy rejasi`}
                    value={r.plan}
                    disabled={pending}
                    onSave={(v) => start(async () => done(await setPlan(r.id, monthStart(0), v), 'Reja saqlandi'))}
                  />
                </td>
                <td className="px-3 py-2">
                  <div className="font-semibold">{money(r.sold)}</div>
                  <div className="mt-1 h-1.5 w-32 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-success"
                      style={{ width: `${Math.min(100, r.progress ?? 0)}%` }}
                    />
                  </div>
                  <div className="text-xs text-subtle">
                    {r.progress == null ? 'reja yo‘q' : `${r.progress}%`} · {r.orders} ta zakaz
                    {r.plan > 0 && r.remaining > 0 ? ` · qoldi ${money(r.remaining)}` : ''}
                  </div>
                </td>
                <td className="px-3 py-2">
                  <div className="font-semibold">{money(r.todayNeeded)}</div>
                  <div className="text-xs text-subtle">bugun sotildi: {money(r.soldToday)}</div>
                </td>
                <td className="px-3 py-2">
                  <Link
                    href={`/lidlar?masul=${r.id}`}
                    className="font-semibold text-primary hover:underline"
                    title={`${r.name}: lidlari doskada (ochiq lidlar — yopilmagan ustunlarda)`}
                  >
                    {r.openLeads}
                  </Link>
                </td>
                <td className={cx('px-3 py-2', r.overdue > 0 && 'font-semibold text-danger')}>{r.overdue}</td>
                <td className="px-3 py-2">
                  <PlanInput
                    label={`${r.name}: keyingi oy rejasi`}
                    value={r.nextPlan}
                    disabled={pending}
                    onSave={(v) =>
                      start(async () => done(await setPlan(r.id, monthStart(1), v), 'Keyingi oy rejasi saqlandi'))
                    }
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {msg && (
        <p
          role={msg.ok ? 'status' : 'alert'}
          className={cx('text-sm font-semibold', msg.ok ? 'text-success' : 'text-danger')}
        >
          {msg.text}
        </p>
      )}
    </div>
  );
}

function PlanInput({
  label,
  value,
  disabled,
  onSave,
}: {
  label: string;
  value: number;
  disabled: boolean;
  onSave: (v: number) => void;
}) {
  const fmt = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const [v, setV] = useState(fmt(value));
  const n = Number(v.replace(/\D/g, '')) || 0;
  return (
    <form
      className="flex items-center gap-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(n);
      }}
    >
      <Input
        aria-label={label}
        inputMode="numeric"
        value={v}
        onChange={(e) => setV(e.target.value.replace(/[^\d ]/g, ''))}
        className="w-36"
      />
      {n !== value && (
        <Button size="sm" type="submit" disabled={disabled}>
          Saqlash
        </Button>
      )}
    </form>
  );
}
