'use client';

import { Truck } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Button, Select, Textarea, cx } from '@/components/ui';
import { recordDelivery } from '../actions';
import { DELIVERY_LABEL, deliveryChoices, deliveryNeedsReason, type DeliveryState } from '../delivery-state';

export function DeliveryPanel({
  lead,
  order,
  state,
  version,
}: {
  lead: string;
  order: string;
  state: DeliveryState | null;
  version: number;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [next, setNext] = useState<DeliveryState | ''>('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  const choices = deliveryChoices(state);
  return (
    <section
      aria-label="Yetkazish holati"
      className="flex min-w-0 flex-col gap-2 rounded-lg border border-line bg-muted/50 p-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
          <Truck className="size-4 text-subtle" aria-hidden /> Yetkazish
        </span>
        <span
          className={cx(
            'rounded-md px-1.5 py-0.5 text-xs font-semibold',
            state === 'delivered'
              ? 'bg-success/10 text-success'
              : state === 'refused' || state === 'returned'
                ? 'bg-warning/10 text-warning'
                : 'bg-muted text-subtle',
          )}
        >
          {state ? DELIVERY_LABEL[state] : 'Qayd etilmagan'}
        </span>
      </div>
      {choices.length > 0 && !open && (
        <Button
          size="sm"
          variant="outline"
          className="self-start text-xs"
          onClick={() => {
            setError('');
            setSaved(false);
            setNext('');
            setNote('');
            setOpen(true);
          }}
        >
          Yetkazishni yangilash
        </Button>
      )}
      {open && (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!next || pending) return;
            setError('');
            start(async () => {
              const result = await recordDelivery({ lead, order, version, state: next, note });
              if (!result.ok) {
                setError(result.error);
                return;
              }
              setOpen(false);
              setSaved(true);
              router.refresh();
            });
          }}
        >
          <label className="flex flex-col gap-1 text-xs font-medium">
            Yangi yetkazish holati
            <Select
              value={next}
              disabled={pending}
              onChange={(e) => {
                setNext(e.target.value as DeliveryState | '');
                setError('');
              }}
            >
              <option value="">Holatni tanlang</option>
              {choices.map((value) => (
                <option key={value} value={value}>
                  {DELIVERY_LABEL[value]}
                </option>
              ))}
            </Select>
          </label>
          {next && deliveryNeedsReason(next) && (
            <label className="flex min-w-0 flex-col gap-1 text-xs font-medium">
              Sababi
              <Textarea
                required
                maxLength={300}
                value={note}
                disabled={pending}
                rows={2}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
          )}
          {error && (
            <p role="alert" className="text-xs text-danger">
              {error}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-1.5">
            <Button size="sm" variant="ghost" disabled={pending} onClick={() => setOpen(false)}>
              Bekor qilish
            </Button>
            <Button type="submit" size="sm" disabled={pending || !next || (deliveryNeedsReason(next) && !note.trim())}>
              Yetkazishni saqlash
            </Button>
          </div>
        </form>
      )}
      {saved && (
        <span role="status" className="text-xs text-success">
          Yetkazish holati saqlandi
        </span>
      )}
    </section>
  );
}
