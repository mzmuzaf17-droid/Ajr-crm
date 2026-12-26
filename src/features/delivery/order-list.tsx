'use client';
import { Phone } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Toast } from '@/components/toast';
import { cx, panelClass } from '@/components/ui';
import { CopyPhone } from '@/features/leads/copy-phone';
import { money } from '@/lib/format';
import type { Role } from '@/lib/labels';
import { formatPhone } from '@/lib/phone';
import { logOrderPhoneCopy } from './actions';
import { OrderActions, type CourierOption } from './order-actions';
import { orderActions, orderStatus, orderStep, STEP_TONE, type PathOrder } from './rules';

export interface OrderRow {
  order: PathOrder;
  name: string;
  /** only for those who may open the client card */
  lead: string | null;
  phone: string;
  /** MicroSIP / tel: link for the call button */
  dial: string;
  address: string;
  note: string | null;
  /** B2.3, for the ROP: "Lead narxidan 100 000 so‘m arzon" */
  price?: string | null;
  /** when, and who: "bugun 14:20 · Aziza · Toshkent xonasi" */
  meta: string;
}

/**
 * Orders one under the other, with the buttons of the reader (B1.4): "Tasdiqlash" of the ROP and "Zakazlar" of the
 * logistics. A row reads from left to right: who and where, what and how much, what to do.
 */
export function OrderList({ rows, couriers, role }: { rows: OrderRow[]; couriers: CourierOption[]; role: Role }) {
  const [done, setDone] = useState<{ text: string; n: number } | null>(null);
  return (
    <>
      {done && (
        <Toast key={done.n} onClose={() => setDone(null)}>
          {done.text}
        </Toast>
      )}
      <ul className="flex flex-col gap-2.5 text-[14px] leading-[1.45]">
        {rows.map((r) => {
          const o = r.order;
          const step = orderStep(o.approval, o.state);
          const { next, more } = orderActions(step, role);
          const part = o.taken_total !== null && o.taken_total !== o.total;
          return (
            <li
              key={o.id}
              data-order={o.id}
              className={cx(panelClass, 'flex flex-wrap items-start gap-x-6 gap-y-3 p-4 max-md:p-3.5')}
            >
              <div className="min-w-0 flex-[1_1_280px]">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  {r.lead ? (
                    <Link href={`/lid/${r.lead}`} className="text-[16px] font-semibold hover:underline">
                      {r.name}
                    </Link>
                  ) : (
                    <b className="text-[16px] font-semibold">{r.name}</b>
                  )}
                  {(step === 'won' || step === 'lost') && (
                    <span className={cx('rounded-lg px-2.5 py-0.5 text-[13px] font-semibold', STEP_TONE[step])}>
                      {orderStatus({ approval: o.approval, state: o.state, reason: o.reason })}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  <a
                    href={r.dial}
                    aria-label={`${r.name}ga qo‘ng‘iroq qilish`}
                    className="inline-flex min-h-8 items-center gap-1.5 font-semibold whitespace-nowrap text-primary-strong tabular-nums hover:underline max-md:min-h-11"
                  >
                    <Phone className="size-4" aria-hidden />
                    {formatPhone(r.phone)}
                  </a>
                  <CopyPhone
                    {...(r.lead ? { lead: r.lead } : { log: () => logOrderPhoneCopy(o.id) })}
                    phone={r.phone}
                    name={r.name}
                    className="flex size-8 flex-none items-center justify-center rounded-full text-subtle hover:bg-muted max-md:size-11"
                  />
                </div>
                <p className="[overflow-wrap:anywhere]">{r.address || 'Manzil yozilmagan'}</p>
                {r.note && <p className="text-[13px] [overflow-wrap:anywhere] text-subtle">Izoh: {r.note}</p>}
              </div>
              <div className="min-w-0 flex-[1_1_220px]">
                <b className="text-[17px] font-semibold whitespace-nowrap">{money(o.taken_total ?? o.total)}</b>
                {part && <span className="ml-2 text-[13px] whitespace-nowrap text-subtle">zakaz {money(o.total)}</span>}
                {r.price && <p className="text-[13.5px] font-semibold">{r.price}</p>}
                <p>
                  {o.items
                    .map(
                      (i) => `${i.name} × ${i.taken !== null && i.taken !== i.qty ? `${i.taken} / ${i.qty}` : i.qty}`,
                    )
                    .join(', ')}
                </p>
                <p className="text-[13px] text-subtle">{r.meta}</p>
              </div>
              <OrderActions
                key={o.version}
                order={o}
                couriers={couriers}
                actions={r.lead ? next.filter((a) => a !== 'fix') : [...next, ...more].filter((a) => a !== 'fix')}
                onDone={(text) => setDone((d) => ({ text: `${r.name}: ${text}`, n: (d?.n ?? 0) + 1 }))}
                className="self-center max-md:w-full max-md:[&>button]:flex-1"
              />
            </li>
          );
        })}
      </ul>
    </>
  );
}
