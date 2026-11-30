import { Card, cx } from '@/components/ui';
import { money } from '@/lib/format';

export interface PlanProgress {
  orders_target: number;
  sum_target: number;
  orders_done: number;
  sum_done: number;
  total_days: number;
  passed_days: number;
  remaining_days: number;
  need_today: number;
  need_today_sum: number;
  pace_low: boolean;
}

function Progress({ label, done, target, fmt }: { label: string; done: number; target: number; fmt: (n: number) => string }) {
  const w = target > 0 ? Math.min(100, Math.round((100 * done) / target)) : 0;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-baseline justify-between text-sm">
        <span className="text-subtle">{label}</span>
        <span className="tabular-nums">
          <b>{fmt(done)}</b> / {fmt(target)}
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={label} aria-valuenow={w} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full rounded-full bg-primary" style={{ width: `${w}%` }} />
      </div>
    </div>
  );
}

/** AC-131: this month's plan, what is left today, pace warning. */
export function PlanCard({ p }: { p: PlanProgress | null }) {
  return (
    <Card className="flex flex-col gap-3 p-5" data-testid="my-plan">
      <h2 className="text-[15px] font-bold">Mening rejam</h2>
      {!p ? (
        <p className="text-sm text-subtle">Bu oy uchun reja qo‘yilmagan. Admin sozlamalarda qo‘yadi.</p>
      ) : (
        <>
          <p className="text-sm">
            {p.remaining_days > 0 ? (
              <>
                Bugun yana <b className="text-lg tabular-nums">{p.need_today}</b> ta buyurtma kerak
                {p.need_today_sum > 0 ? ` (${money(p.need_today_sum)})` : ''} · qolgan ish kuni: {p.remaining_days}
              </>
            ) : (
              'Oy tugadi'
            )}
          </p>
          <Progress label="Tasdiqlangan buyurtmalar" done={p.orders_done} target={p.orders_target} fmt={(n) => String(n)} />
          <Progress label="Summa" done={Number(p.sum_done)} target={Number(p.sum_target)} fmt={money} />
          <p className={cx('text-sm font-semibold', p.pace_low ? 'text-[#B45309]' : 'text-[#15803D]')}>
            {p.pace_low ? 'Sur’at past — kunlik rejaga yetish kerak' : 'Reja bo‘yicha ketyapsiz'}
          </p>
        </>
      )}
    </Card>
  );
}

export interface RatingRow {
  rank: number;
  profile_id: string;
  full_name: string;
  orders_month: number;
  sum_month: number;
  is_me: boolean;
}

/** AC-132: room rating by confirmed money this month, then count. */
export function RatingCard({ rows }: { rows: RatingRow[] }) {
  return (
    <Card className="flex flex-col gap-2 p-5" data-testid="rating">
      <h2 className="text-[15px] font-bold">Reyting, shu oy</h2>
      {rows.length === 0 ? (
        <p className="text-sm text-subtle">Xonada operator yo‘q.</p>
      ) : (
        <ol className="flex flex-col divide-y divide-line">
          {rows.map((r) => (
            <li key={r.profile_id} className={cx('flex items-center gap-3 py-2 text-sm', r.is_me && 'font-semibold')}>
              <span className={cx('flex size-7 items-center justify-center rounded-full text-xs font-bold', r.rank === 1 ? 'bg-primary text-white' : 'bg-muted')}>{r.rank}</span>
              <span className="flex-1 truncate">
                {r.full_name}
                {r.is_me ? ' (siz)' : ''}
              </span>
              <span className="text-subtle tabular-nums">{r.orders_month} ta</span>
              <span className="w-32 text-right text-money tabular-nums">{money(Number(r.sum_month))}</span>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
