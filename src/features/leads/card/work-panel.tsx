'use client';
import { Search, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cx } from '@/components/ui';
import { DELIVERY_LABEL, DELIVERY_TONE, type DeliveryState } from '@/features/delivery/rules';
import { useCard, type CardTab } from './card-context';
import { Dock, type TaskView } from './dock';
import { CartIcon, CheckIcon, DownIcon } from './icons';
import { IllnessView, type ClientHealth, type Script } from './illness-view';
import { GO, ICON } from './kit';
import type { MyTemplate } from './quick-notes';
import { FILTERS, shows, type Colleague, type TalkDay, type TalkFilter } from './talk';
import { TalkView } from './talk-view';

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

/** The right side of the card: the talk with its tasks and note box, the illness pages, the orders. */
export function WorkPanel({
  days,
  tasks,
  staff,
  templates,
  owner,
  scripts,
  health,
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
  owner: { id: string | null; name: string | null };
  scripts: Script[];
  /** what the illness pages need to know about the client */
  health: ClientHealth;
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
  const [query, setQuery] = useState<string | null>(null);
  // Typed on an illness page: kept while another tab is open.
  const [typed, setTyped] = useState<Record<string, string>>({});
  const pick = (id: CardTab, label: ReactNode, className?: string) => (
    <button
      type="button"
      data-flat
      aria-pressed={tab === id}
      onClick={() => setTab(id)}
      className={cx(
        'relative h-[52px] flex-none text-[14.5px] whitespace-nowrap',
        tab === id
          ? 'font-semibold text-fg after:absolute after:inset-x-0 after:bottom-0 after:h-[2.5px] after:rounded-full after:bg-k-accent'
          : 'font-medium text-subtle hover:text-fg',
        className,
      )}
    >
      {label}
    </button>
  );
  return (
    <section aria-label="Suhbat va ishlar" className="relative flex min-w-0 flex-1 flex-col bg-k-panel">
      <div className="flex flex-none items-center justify-between gap-2 border-b border-line px-6 max-[700px]:px-3 max-[700px]:pr-1.5">
        <div
          role="group"
          aria-label="Bo‘limlar"
          className="flex min-w-0 gap-7 overflow-x-auto [scrollbar-width:none] max-[1000px]:gap-5 max-[700px]:flex-1 max-[700px]:gap-4 max-[700px]:pr-[22px] max-[700px]:[mask-image:linear-gradient(to_right,#000_calc(100%-28px),transparent)]"
        >
          {pick('chat', 'Umumiy chat')}
          {pick('info', 'Ma’lumot', 'min-[701px]:hidden')}
          {pick('scripts', 'Kasallik skriptlari')}
          {pick(
            'orders',
            <>
              Zakazlar <span className="ml-1 font-normal text-subtle">{orders.length}</span>
            </>,
          )}
        </div>
        {tab === 'chat' && (
          <span className="flex flex-none items-center gap-1">
            <button
              type="button"
              aria-label="Chatdan qidirish"
              title="Chatdan qidirish"
              aria-expanded={query !== null}
              onClick={() => setQuery((q) => (q === null ? '' : null))}
              className={cx(ICON, query !== null && 'bg-k-13 text-k-accent')}
            >
              <Search size={18} aria-hidden />
            </button>
            <Filter days={days} tasks={tasks.length} />
          </span>
        )}
      </div>
      <Toast />
      <div className="flex min-h-0 flex-1 flex-col">
        {tab === 'chat' && (
          <>
            {query !== null && (
              <div className="flex flex-none items-center gap-2 border-b border-line px-6 py-2 text-subtle max-[700px]:px-3">
                <Search size={16} aria-hidden className="flex-none" />
                <input
                  autoFocus
                  type="search"
                  aria-label="Chatdan qidirish"
                  placeholder="So‘z, ism yoki vazifa"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== 'Escape') return;
                    e.preventDefault();
                    setQuery(null);
                  }}
                  className="kc-bare h-8 min-w-0 flex-1 bg-transparent text-[14.5px] text-fg outline-none max-[700px]:h-11 max-[700px]:text-[16px] [&::-webkit-search-cancel-button]:hidden"
                />
                <button type="button" aria-label="Qidiruvni yopish" onClick={() => setQuery(null)} className={ICON}>
                  <X size={17} aria-hidden />
                </button>
              </div>
            )}
            <TalkView days={days} tasks={tasks} query={query ?? ''} />
          </>
        )}
        {tab === 'info' && <div className="px-[18px] pt-3 pb-[18px]">{info}</div>}
        {tab === 'scripts' && (
          <IllnessView scripts={scripts} health={health} objections={objections} typed={typed} setTyped={setTyped} />
        )}
        {tab === 'orders' && <Orders list={orders} value={value} canOrder={canOrder} delivery={delivery} />}
        {/* Always there: a note that was begun waits while another tab is open. */}
        <div hidden={tab !== 'chat'} className="flex-none">
          <Dock days={days} tasks={tasks} staff={staff} templates={templates} owner={owner} />
        </div>
      </div>
    </section>
  );
}

/** What was just saved, or why it was not. */
function Toast() {
  const { toast } = useCard();
  return (
    <div
      role="status"
      data-toast
      className="pointer-events-none absolute top-[62px] right-[22px] z-[7] max-[700px]:fixed max-[700px]:inset-x-3 max-[700px]:top-auto max-[700px]:bottom-4 max-[700px]:z-50 max-[700px]:text-center"
    >
      {toast && (
        <span
          key={toast.n}
          className={cx(
            'kc-fade inline-flex items-center gap-1.5 rounded-[10px] px-3 py-2 text-left text-[13.5px] font-medium shadow-k-menu',
            toast.tone === 'ok'
              ? 'bg-success-soft text-success-strong'
              : toast.tone === 'warn'
                ? 'bg-warning-soft text-warning-strong'
                : 'bg-k-late text-k-late-fg',
          )}
        >
          {toast.tone === 'ok' && <CheckIcon size={14} />}
          {toast.text}
        </span>
      )}
    </div>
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
          'inline-flex min-h-8 items-center gap-[5px] rounded-[9px] border border-line bg-card px-2.5 text-[13px] font-medium whitespace-nowrap max-[700px]:min-h-11 max-[700px]:gap-0.5 max-[700px]:border-0 max-[700px]:bg-transparent max-[700px]:px-1.5',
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

const PAGE =
  'min-h-[260px] flex-[1_1_0px] overflow-y-auto px-6 pt-4 pb-[18px] [scrollbar-width:thin] max-[700px]:flex-none max-[700px]:px-3';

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
          className="flex flex-none flex-wrap items-center gap-x-[18px] gap-y-1.5 rounded-xl border border-line bg-card px-4 py-3.5"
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
            'inline-flex min-h-[46px] flex-none items-center gap-2 self-start rounded-[10px] px-5 text-[15px]',
          )}
        >
          <CartIcon size={18} />
          Buyurtma urish
        </button>
      )}
    </div>
  );
}
