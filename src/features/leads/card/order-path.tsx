'use client';
import { Check, Truck, X } from 'lucide-react';
import { cx } from '@/components/ui';
import { OrderActions, type CourierOption } from '@/features/delivery/order-actions';
import { orderActions, orderStep, type PathOrder, type PathStep } from '@/features/delivery/rules';
import { useCard } from './card-context';

const LOOK: Record<PathStep['look'], string> = {
  done: 'bg-primary text-primary-fg',
  now: 'bg-card ring-2 ring-primary ring-inset',
  next: 'bg-card inset-ring-[1.5px] inset-ring-k-field',
  won: 'bg-success-solid text-success-solid-fg',
  bad: 'bg-danger-solid text-danger-solid-fg',
};

/** "Zakaz yo‘li" under the stages (B1.4): the ROP, the courier, the result; buttons only for the one whose turn it is. */
export function OrderPath({
  order,
  steps,
  note,
  price,
  couriers,
}: {
  order: PathOrder;
  steps: PathStep[];
  /** what the ROP wrote when giving it back */
  note: string | null;
  /** for the ROP before the answer (B2.3): the sum, how far it is from the price table, a first order from the Baza */
  price: string | null;
  couriers: CourierOption[];
}) {
  const { lead, openOrder, say } = useCard();
  if (!steps.length) return null;
  const { next } = orderActions(orderStep(order.approval, order.state), lead.role);
  return (
    <section
      aria-label="Zakaz yo‘li"
      data-order-path
      className="flex flex-none flex-wrap items-center gap-x-5 gap-y-2 border-b border-line bg-k-panel px-3.5 py-2 max-[700px]:gap-x-2 max-[700px]:px-3"
    >
      <h2 className="flex flex-none items-center gap-2 text-[14px] font-semibold max-[700px]:sr-only">
        <Truck size={18} strokeWidth={1.9} aria-hidden className="text-k-accent" />
        Zakaz yo‘li
      </h2>
      <ol className="flex min-w-0 flex-[1_1_440px] items-start gap-x-5 max-[700px]:flex-[1_1_100%] max-[700px]:gap-x-1.5">
        {steps.map((s, i) => (
          <li
            key={i}
            data-look={s.look}
            aria-current={s.look === 'now' ? 'step' : undefined}
            className="flex min-w-0 items-center gap-2 max-[700px]:flex-1 max-[700px]:flex-col max-[700px]:gap-1 max-[700px]:text-center"
          >
            <span
              aria-hidden
              className={cx('flex size-[26px] flex-none items-center justify-center rounded-full', LOOK[s.look])}
            >
              {(s.look === 'done' || s.look === 'won') && <Check size={15} strokeWidth={2.6} />}
              {s.look === 'bad' && <X size={15} strokeWidth={2.6} />}
              {s.look === 'now' && <span className="size-2.5 rounded-full bg-primary" />}
            </span>
            <span className="min-w-0 max-[700px]:w-full">
              <span
                className={cx('block text-[13.5px] leading-[18px] font-semibold', s.look === 'next' && 'text-subtle')}
              >
                {s.name}
              </span>
              <span className="block text-[12.5px] leading-[16px] [overflow-wrap:anywhere] text-subtle">
                {s.detail}
              </span>
            </span>
          </li>
        ))}
      </ol>
      {lead.own && (
        <OrderActions
          key={`${order.id}-${order.version}`}
          order={order}
          couriers={couriers}
          actions={next}
          onFix={openOrder}
          onDone={(text) => say(text)}
          className="flex-none max-[700px]:w-full max-[700px]:[&>button]:flex-1"
        />
      )}
      {price && <p className="flex-[1_1_100%] text-[13.5px]">{price}</p>}
      {note && <p className="flex-[1_1_100%] text-[13.5px]">ROP izohi: “{note}”</p>}
    </section>
  );
}

/** Under the order in "Zakazlar": the steps that are seldom needed (cancel, take back, undo). */
export function OrderMore({ order, couriers }: { order: PathOrder; couriers: CourierOption[] }) {
  const { lead, openOrder, say } = useCard();
  const { more } = orderActions(orderStep(order.approval, order.state), lead.role);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <OrderActions
        key={`${order.id}-${order.version}`}
        order={order}
        couriers={couriers}
        actions={more}
        onFix={openOrder}
        onDone={(text) => say(text)}
      />
    </div>
  );
}
