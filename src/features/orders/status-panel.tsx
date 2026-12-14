'use client';
import { Check } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Button, cx, Input, Select } from '@/components/ui';
import { date, time } from '@/lib/format';
import type { Role } from '@/lib/labels';
import { approveOrder, closeOrder, handOrder } from './actions';

export interface OrderStatusRow {
  id: string;
  status: string;
  created_at: Date | string;
  operator_name: string | null;
  approved_at: Date | string | null;
  approved_by_name: string | null;
  handed_at: Date | string | null;
  handed_by_name: string | null;
  courier_name: string | null;
  closed_at: Date | string | null;
  closed_by_name: string | null;
  refuse_reason: string | null;
}

const RANK: Record<string, number> = { confirmed: 0, approved: 1, handed: 2, success: 3, refused: 3 };

/**
 * The 4 order steps left to right, done ones green with date and who.
 * "Tasdiqlash" — ROP/admin; the other 3 — logistics/admin; everyone else only sees it (MVP plan).
 */
export function OrderStatusPanel({
  order,
  role,
  couriers = [],
}: {
  order: OrderStatusRow;
  role: Role;
  couriers?: { id: string; full_name: string }[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [courier, setCourier] = useState('');
  const [refusing, setRefusing] = useState(false);
  const [reason, setReason] = useState('');
  const rank = RANK[order.status] ?? 0;
  const refused = order.status === 'refused';
  const act = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) setError(r.error ?? 'Saqlanmadi');
      else router.refresh();
    });

  const steps = [
    { label: 'Yangi', at: order.created_at, by: order.operator_name },
    { label: 'Tasdiqlandi', at: order.approved_at, by: order.approved_by_name },
    {
      label: 'Kuryerga topshirildi',
      at: order.handed_at,
      by: order.handed_by_name && `${order.handed_by_name}${order.courier_name ? ` → ${order.courier_name}` : ''}`,
    },
    { label: refused ? 'Rad etildi' : 'Muvaffaqiyatli', at: order.closed_at, by: order.closed_by_name },
  ];
  const canApprove = rank === 0 && (role === 'rop' || role === 'admin');
  const logistics = role === 'logistics' || role === 'admin';

  return (
    <div className="flex flex-col gap-2" aria-label="Buyurtma holati" role="group">
      <ol className="grid grid-cols-[repeat(auto-fit,minmax(6.5rem,1fr))] gap-1">
        {steps.map((s, i) => {
          const done = i <= rank;
          const bad = done && i === 3 && refused;
          return (
            <li
              key={s.label}
              className={cx(
                'flex min-w-0 flex-col gap-0.5 rounded-lg border px-2 py-1.5 text-[11px] leading-tight',
                bad
                  ? 'border-danger-line bg-danger-soft text-danger-strong'
                  : done
                    ? 'border-success-line bg-success-soft text-success-strong'
                    : 'border-line text-subtle',
              )}
            >
              <span className="flex items-center gap-1 font-semibold">
                {done && !bad && <Check className="size-3 shrink-0" aria-hidden />}
                <span className="truncate">{s.label}</span>
                <span className="sr-only">{done ? ' — bajarildi' : ' — hali emas'}</span>
              </span>
              {done && s.at && <span className="truncate">{`${date(s.at)} ${time(s.at)}`}</span>}
              {done && s.by && <span className="truncate">{s.by}</span>}
            </li>
          );
        })}
      </ol>
      {refused && order.refuse_reason && <p className="text-xs text-danger">Sabab: {order.refuse_reason}</p>}

      {canApprove && (
        <Button size="sm" className="self-start" disabled={pending} onClick={() => act(() => approveOrder(order.id))}>
          Tasdiqlash
        </Button>
      )}
      {logistics && rank === 1 && (
        <div className="flex flex-wrap items-center gap-2">
          <Select aria-label="Kuryer" value={courier} onChange={(e) => setCourier(e.target.value)} className="w-auto">
            <option value="">Kuryerni tanlang</option>
            {couriers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.full_name}
              </option>
            ))}
          </Select>
          <Button size="sm" disabled={pending} onClick={() => act(() => handOrder(order.id, courier))}>
            Kuryerga topshirish
          </Button>
        </div>
      )}
      {logistics && rank === 2 && !refusing && (
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="success"
            disabled={pending}
            onClick={() => act(() => closeOrder(order.id, 'success', ''))}
          >
            Muvaffaqiyatli
          </Button>
          <Button size="sm" variant="outline" disabled={pending} onClick={() => setRefusing(true)}>
            Rad etildi
          </Button>
        </div>
      )}
      {logistics && rank === 2 && refusing && (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!reason.trim()) return setError('Rad etish sababini yozing');
            act(() => closeOrder(order.id, 'refused', reason));
          }}
        >
          <Input
            aria-label="Rad etish sababi"
            placeholder="Masalan: mijoz olmadi"
            value={reason}
            maxLength={500}
            onChange={(e) => setReason(e.target.value)}
            className="w-auto min-w-48 flex-1"
          />
          <Button size="sm" variant="danger" type="submit" disabled={pending}>
            Rad etildi deb saqlash
          </Button>
          <Button size="sm" variant="ghost" type="button" onClick={() => setRefusing(false)}>
            Bekor qilish
          </Button>
        </form>
      )}
      {error && (
        <p role="alert" className="text-xs font-semibold text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
