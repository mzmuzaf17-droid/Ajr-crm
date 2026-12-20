'use client';
import { useRouter } from 'next/navigation';
import { useId, useState, useTransition } from 'react';
import { Badge, Button, Input, Select, Textarea, cx } from '@/components/ui';
import type { CardOrder } from '@/features/leads/queries';
import { date, localDateISO } from '@/lib/format';
import { setOrderDelivery } from './actions';
import {
  DELIVERY_LABEL,
  NOT_SENT_LABEL,
  RETURN_REASONS,
  RETURN_REASON_LABEL,
  deliveryChoices,
  needsNote,
  type DeliveryState,
  type ReturnReason,
} from './rules';

export type CourierOption = { id: string; full_name: string };

const TONE: Record<DeliveryState | 'none', string> = {
  none: 'bg-muted text-subtle',
  with_courier: 'bg-primary-soft text-primary-strong',
  delivered: 'bg-success-soft text-success-strong',
  returned: 'bg-warning-soft text-warning-strong',
  canceled: 'bg-danger-soft text-danger-strong',
};

const BUTTON: Record<DeliveryState, string> = {
  with_courier: 'Kuryerga berish',
  delivered: 'Yetkazildi (pul olindi)',
  returned: 'Qaytdi',
  canceled: 'Bekor qilish',
};

/** B1: the delivery step of a confirmed order, on the lead card under "Buyurtma". */
export function DeliveryPanel({ order, couriers }: { order: CardOrder; couriers: CourierOption[] }) {
  const router = useRouter();
  const ids = useId();
  const [form, setForm] = useState<DeliveryState | null>(null);
  const [courier, setCourier] = useState(order.courier_id ?? '');
  const [day, setDay] = useState(order.delivery_date ?? localDateISO());
  const [reason, setReason] = useState<ReturnReason | ''>('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const state = order.delivery_state;
  const choices = deliveryChoices(state);

  function save(next: DeliveryState) {
    setError(null);
    start(async () => {
      const r = await setOrderDelivery({
        order: order.id,
        state: next,
        expected_version: order.delivery_version,
        ...(next === 'with_courier' ? { courier_id: courier || undefined, delivery_date: day || undefined } : {}),
        ...(next === 'returned' && reason ? { reason } : {}),
        note,
      }).catch(() => ({
        ok: false as const,
        code: 'NETWORK',
        error: 'Internet bilan aloqa yo‘q. Qayta urinib ko‘ring.',
      }));
      if (!r.ok) {
        if (r.code === 'STALE_DELIVERY') router.refresh();
        return setError(r.error);
      }
      setForm(null);
      setNote('');
      setReason('');
      router.refresh();
    });
  }

  // "Yetkazildi" needs no extra input: one press saves it.
  const pick = (next: DeliveryState) => {
    setError(null);
    if (next === 'delivered') return save(next);
    setForm(next);
  };

  return (
    <div className="flex flex-col gap-2 border-t border-line pt-2" aria-label="Yetkazish">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-subtle">Yetkazish</span>
        <Badge className={cx('text-xs', TONE[state ?? 'none'])} data-testid="delivery-state">
          {state ? DELIVERY_LABEL[state] : NOT_SENT_LABEL}
        </Badge>
      </div>
      {order.courier_name && (
        <p className="text-xs break-words text-subtle">
          Kuryer: {order.courier_name}
          {order.courier_phone ? ` · ${order.courier_phone}` : ''}
          {order.delivery_date ? ` · ${date(order.delivery_date)}` : ''}
        </p>
      )}
      {state === 'delivered' && order.course_end && (
        <p className="text-xs text-success-strong" data-testid="course-end">
          Kurs tugashi: {date(order.course_end)}
        </p>
      )}
      {state === 'returned' && order.return_reason && (
        <p className="text-xs text-warning-strong">Sabab: {RETURN_REASON_LABEL[order.return_reason]}</p>
      )}

      {form === null && choices.length > 0 && (
        <div className="grid grid-cols-2 gap-1.5">
          {choices.map((c) => (
            <Button
              key={c}
              size="sm"
              variant={c === 'delivered' ? 'success' : c === 'canceled' || c === 'returned' ? 'outline' : 'soft'}
              className="whitespace-normal"
              disabled={pending}
              onClick={() => pick(c)}
            >
              {BUTTON[c]}
            </Button>
          ))}
        </div>
      )}

      {form !== null && (
        <form
          className="flex flex-col gap-2 rounded-lg border border-line bg-muted/40 p-2"
          onSubmit={(e) => {
            e.preventDefault();
            save(form);
          }}
        >
          <p className="text-xs font-semibold">{BUTTON[form]}</p>
          {form === 'with_courier' && (
            <>
              <label className="flex flex-col gap-1 text-xs text-subtle" htmlFor={`${ids}-c`}>
                Kuryer
                <Select id={`${ids}-c`} value={courier} onChange={(e) => setCourier(e.target.value)} required>
                  <option value="">— tanlang —</option>
                  {couriers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.full_name}
                    </option>
                  ))}
                </Select>
              </label>
              {couriers.length === 0 && (
                <p className="text-xs text-warning-strong">Kuryerlar ro‘yxati bo‘sh. Admin Sozlamalarda qo‘shadi.</p>
              )}
              <label className="flex flex-col gap-1 text-xs text-subtle" htmlFor={`${ids}-d`}>
                Yetkazish sanasi
                <Input
                  id={`${ids}-d`}
                  type="date"
                  value={day}
                  min={localDateISO()}
                  onChange={(e) => setDay(e.target.value)}
                  required
                />
              </label>
            </>
          )}
          {form === 'returned' && (
            <label className="flex flex-col gap-1 text-xs text-subtle" htmlFor={`${ids}-r`}>
              Qaytish sababi
              <Select
                id={`${ids}-r`}
                value={reason}
                onChange={(e) => setReason(e.target.value as ReturnReason)}
                required
              >
                <option value="">— tanlang —</option>
                {RETURN_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {RETURN_REASON_LABEL[r]}
                  </option>
                ))}
              </Select>
            </label>
          )}
          <label className="flex flex-col gap-1 text-xs text-subtle" htmlFor={`${ids}-n`}>
            {form === 'returned' && reason && needsNote(reason) ? 'Izoh (majburiy)' : 'Izoh (ixtiyoriy)'}
            <Textarea
              id={`${ids}-n`}
              className="min-h-14"
              maxLength={300}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          <div className="flex gap-1.5">
            <Button type="submit" size="sm" disabled={pending}>
              {pending ? 'Saqlanmoqda…' : 'Saqlash'}
            </Button>
            <Button size="sm" variant="ghost" disabled={pending} onClick={() => setForm(null)}>
              Bekor
            </Button>
          </div>
        </form>
      )}
      {error && (
        <p className="text-xs font-semibold text-danger" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
