'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cx } from '@/components/ui';
import { DELIVERY_LABEL, DELIVERY_TONE, type DeliveryState } from '@/features/delivery/rules';
import type { SalesScript } from '../queries';
import { useCard, type CardTab } from './card-context';
import { Composer } from './composer';
import { CartIcon, DownIcon } from './icons';
import { GO } from './kit';
import type { MyTemplate } from './quick-notes';
import { FILTERS, shows, type Colleague, type TalkDay, type TalkFilter } from './talk';
import { TalkView } from './talk-view';
import { TaskStrip, type TaskView } from './task-strip';

export interface OrderView {
  id: string;
  /** "12-iyun" */
  day: string;
  items: string;
  address: string;
  state: DeliveryState | null;
  sum: string;
  /** the order of this very lead */
  own: boolean;
}

/** The right side of the card: the talk with its tasks, scripts, orders, and the note box under all of them. */
export function WorkPanel({
  days,
  tasks,
  staff,
  templates,
  scripts,
  scriptFor,
  objections,
  orders,
  value,
  canOrder,
  delivery,
  info,
}: {
  days: TalkDay[];
  tasks: TaskView[];
  staff: Colleague[];
  templates: MyTemplate[];
  scripts: SalesScript[];
  /** the script for this client's problem */
  scriptFor: string | null;
  /** ready answers for this client's product (B3.3) */
  objections: ReactNode;
  orders: OrderView[];
  /** "Mijoz olgan: …", only when there is more than one order to sum up. */
  value: string | null;
  canOrder: boolean;
  /** delivery steps of this lead's order */
  delivery: ReactNode;
  /** the client's details, for the "Ma’lumot" tab of a phone */
  info: ReactNode;
}) {
  const { tab, setTab } = useCard();
  const pill = (id: CardTab, label: string, className?: string) => (
    <button
      type="button"
      aria-pressed={tab === id}
      onClick={() => setTab(id)}
      className={cx(
        'min-h-[42px] flex-none rounded-[21px] px-4 text-[15px] font-semibold whitespace-nowrap max-[700px]:min-h-11 max-[700px]:px-[11px] max-[700px]:text-[14px]',
        tab === id ? 'bg-primary text-primary-fg' : 'bg-transparent text-k-strong',
        className,
      )}
    >
      {label}
    </button>
  );
  return (
    <section
      aria-label="Suhbat va ishlar"
      className="relative flex min-w-0 flex-1 flex-col overflow-hidden rounded-[22px] bg-k-side shadow-k-side"
    >
      <div className="flex flex-none items-center justify-between gap-2 px-3.5 pt-2.5 pb-[9px] max-[700px]:pr-2">
        <div
          role="group"
          aria-label="Bo‘limlar"
          className="flex min-w-0 gap-1 overflow-x-auto [scrollbar-width:none] max-[700px]:flex-1 max-[700px]:gap-0 max-[700px]:pr-[22px] max-[700px]:[mask-image:linear-gradient(to_right,#000_calc(100%-28px),transparent)]"
        >
          {pill('chat', 'Umumiy chat')}
          {pill('info', 'Ma’lumot', 'min-[701px]:hidden')}
          {pill('scripts', 'Kasallik skriptlari')}
          {pill('orders', `Zakazlar ${orders.length}`)}
        </div>
        {tab === 'chat' && <Filter days={days} tasks={tasks.length} />}
      </div>
      <div className="flex min-h-0 flex-1 flex-col">
        {tab === 'chat' && (
          <>
            <TalkView days={days} />
            <TaskStrip tasks={tasks} templates={templates} />
          </>
        )}
        {tab === 'info' && <div className="px-[18px] pt-1.5 pb-[18px]">{info}</div>}
        {tab === 'scripts' && <Scripts list={scripts} mine={scriptFor} objections={objections} />}
        {tab === 'orders' && <Orders list={orders} value={value} canOrder={canOrder} delivery={delivery} />}
        <Composer days={days} staff={staff} templates={templates} />
      </div>
    </section>
  );
}

/** What the talk shows: one word with an arrow, the choices with their numbers under it. */
function Filter({ days, tasks }: { days: TalkDay[]; tasks: number }) {
  const { filter, setFilter } = useCard();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const name = FILTERS.find(([k]) => k === filter)![1];
  const all = days.flatMap((d) => d.items);
  const number = (f: TalkFilter) =>
    f === 'all'
      ? ''
      : f === 'tasks'
        ? tasks
        : f === 'calls'
          ? all.filter((x) => x.type === 'call').length
          : all.filter((x) => shows(f, x)).length;
  useEffect(() => {
    if (open) menu.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
  }, [open]);
  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  return (
    <span
      className="relative flex-none"
      onKeyDown={(e) => {
        if (!open) return;
        if (e.key === 'Escape') {
          e.preventDefault();
          close();
        }
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          const items = [...(menu.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? [])];
          const at = items.indexOf(document.activeElement as HTMLElement);
          items[(at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
        }
      }}
    >
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Nimani ko‘rsatish: ${name}`}
        onClick={() => setOpen((v) => !v)}
        className={cx(
          'inline-flex min-h-9 items-center gap-[5px] rounded-[18px] pr-2.5 pl-[13px] text-[14px] font-semibold whitespace-nowrap max-[700px]:min-h-11 max-[700px]:gap-0.5 max-[700px]:pr-1.5 max-[700px]:pl-1 max-[700px]:text-[13px]',
          filter === 'all' ? 'text-k-strong' : 'text-k-accent',
        )}
      >
        {name}
        <span className={cx('flex', open && 'rotate-180')}>
          <DownIcon size={15} strokeWidth={2.2} />
        </span>
      </button>
      {open && (
        <>
          <span aria-hidden onClick={() => setOpen(false)} className="fixed inset-0 z-[4]" />
          <div
            ref={menu}
            role="menu"
            aria-label="Nimani ko‘rsatish"
            className="kc-fade absolute top-[calc(100%+5px)] right-0 z-[5] w-[204px] rounded-xl border border-line bg-k-pop p-[5px] shadow-k-menu"
          >
            {FILTERS.map(([k, label]) => (
              <button
                key={k}
                type="button"
                role="menuitemradio"
                aria-checked={filter === k}
                onClick={() => {
                  setFilter(k);
                  close();
                }}
                className={cx(
                  'flex min-h-[34px] w-full items-center justify-between rounded-lg px-2.5 text-left text-[14px] text-fg max-[700px]:min-h-11',
                  filter === k ? 'bg-k-8 font-semibold' : 'font-medium',
                )}
              >
                {label}
                <span className="text-[13px] font-normal text-subtle">{number(k)}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </span>
  );
}

const PAGE = 'min-h-[260px] flex-[1_1_0px] overflow-y-auto px-[18px] pt-2.5 pb-[18px] [scrollbar-width:thin]';

/** What to say, by ailment. The admin writes the texts in "Sozlamalar". */
function Scripts({ list, mine, objections }: { list: SalesScript[]; mine: string | null; objections: ReactNode }) {
  const [id, setId] = useState(mine ?? list[0]?.id ?? null);
  const s = list.find((x) => x.id === id) ?? list[0];
  if (!s)
    return (
      <div className={cx(PAGE, 'flex flex-col gap-4')}>
        <p className="text-subtle">Hali skript yozilmagan. Admin “Sozlamalar”da qo‘shadi.</p>
        {objections}
      </div>
    );
  const part = (title: string, text: string) =>
    text && (
      <div className="flex flex-col gap-[5px]">
        <h3 className="text-[15px] font-semibold">{title}</h3>
        <p className="max-w-[68ch] text-[15px] leading-[1.55] whitespace-pre-wrap">{text}</p>
      </div>
    );
  return (
    <div className={cx(PAGE, 'flex flex-wrap content-start gap-5')}>
      <div role="group" aria-label="Kasalliklar" className="flex flex-[1_1_200px] flex-col gap-[3px]">
        {list.map((x) => (
          <button
            key={x.id}
            type="button"
            aria-pressed={x.id === s.id}
            onClick={() => setId(x.id)}
            className={cx(
              'flex min-h-11 items-center justify-between gap-2 rounded-[22px] px-[13px] text-left text-[15px] font-semibold',
              x.id === s.id ? 'bg-k-11 text-k-accent' : 'text-fg',
            )}
          >
            {x.title}
            {x.id === mine && <span className="text-[13px] font-medium text-subtle">shu mijoz</span>}
          </button>
        ))}
      </div>
      <div className="flex min-w-0 flex-[999_1_460px] flex-col gap-[17px] max-[700px]:flex-[1_1_100%]">
        <div className="flex items-baseline gap-2.5">
          <h2 className="text-[20px] font-semibold">{s.title}</h2>
          {s.is_sample && <span className="text-[13px] text-subtle">Namuna matn</span>}
        </div>
        {part('Salomlashish', s.greeting)}
        {s.questions.length > 0 && (
          <div key={s.id} className="flex flex-col gap-[5px]">
            <h3 className="text-[15px] font-semibold">So‘rang</h3>
            {s.questions.map((q) => (
              <label key={q} className="flex min-h-[34px] items-center gap-2.5 text-[15px] max-[700px]:min-h-11">
                <input type="checkbox" className="m-0 size-[19px] flex-none accent-(--link)" />
                {q}
              </label>
            ))}
          </div>
        )}
        {part('Tushuntiring', s.explain)}
        {part('«Qimmat» desa', s.objection)}
        {objections}
        <div className="rounded-[13px] bg-warning-soft px-[15px] py-[11px] text-[14px] text-warning-strong">
          <b className="font-semibold">Aytmang:</b> «davolaydi», «100% kafolat», «boshqasini ichmang».
        </div>
      </div>
    </div>
  );
}

function Orders({
  list,
  value,
  canOrder,
  delivery,
}: {
  list: OrderView[];
  value: string | null;
  canOrder: boolean;
  delivery: ReactNode;
}) {
  const { openOrder } = useCard();
  return (
    <div data-orders className={cx(PAGE, 'flex flex-col gap-2.5')}>
      {list.map((o) => (
        <div
          key={o.id}
          data-order={o.own ? 'own' : 'other'}
          className="flex flex-none flex-wrap items-center gap-x-[18px] gap-y-1.5 rounded-[15px] border border-line bg-card px-4 py-3.5"
        >
          <div className="min-w-0 flex-[1_1_260px]">
            <b className="text-[15px] font-semibold">Zakaz · {o.day}</b>
            <div>{o.items}</div>
            <div className="text-[13px] [overflow-wrap:anywhere] text-subtle">{o.address}</div>
          </div>
          <span
            data-testid={o.own ? 'delivery-state' : undefined}
            className={cx('rounded-lg px-[11px] py-1 text-[13px] font-semibold', DELIVERY_TONE[o.state ?? 'none'])}
          >
            {o.state ? DELIVERY_LABEL[o.state] : 'Yangi'}
          </span>
          <b className="text-[17px] font-semibold whitespace-nowrap">{o.sum}</b>
          {o.own && delivery && <div className="min-w-0 flex-[1_1_100%]">{delivery}</div>}
        </div>
      ))}
      {!list.length && <p className="text-subtle">Hali zakaz yo‘q</p>}
      {value && (
        <p data-testid="customer-ltv" className="flex-none text-[13px] text-subtle">
          {value}
        </p>
      )}
      {canOrder && (
        <button
          type="button"
          onClick={() => openOrder()}
          className={cx(
            GO,
            'inline-flex min-h-[46px] flex-none items-center gap-2 self-start rounded-[23px] px-5 text-[15px]',
          )}
        >
          <CartIcon size={18} />
          Buyurtma urish
        </button>
      )}
    </div>
  );
}
