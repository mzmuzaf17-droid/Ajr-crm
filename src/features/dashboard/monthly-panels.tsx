import { ArrowUpRight, CircleCheck, ListFilter, Package, Phone, Users } from 'lucide-react';
import Link from 'next/link';
import { number, when } from '@/lib/format';
import { TASK_LABEL, type TaskKind } from '@/lib/labels';
import { retainedPercent, type MonthlyDashboard } from './monthly';

export type CallItem = {
  id: string;
  kind: TaskKind;
  due_at: Date;
  bucket: 'overdue' | 'today';
  full_name: string | null;
};

const monthNames = [
  'Yanvar',
  'Fevral',
  'Mart',
  'Aprel',
  'May',
  'Iyun',
  'Iyul',
  'Avgust',
  'Sentabr',
  'Oktabr',
  'Noyabr',
  'Dekabr',
];

export function MonthlyPanels({ data, demo }: { data: MonthlyDashboard; demo: boolean }) {
  const month = monthNames[Number(data.month.slice(5, 7)) - 1];
  const percent = retainedPercent(data.delivered, data.orders);
  const delivered = data.leads_delivered ?? 0;
  const remainingOrders = data.leads_ordered - delivered;
  const withoutOrder = data.leads - data.leads_ordered;
  const colours = { kept: '#1b49d0', ordered: '#778bd4', none: '#dce3f2' };
  const end = (n: number) => (data.leads === 0 ? 0 : (100 * n) / data.leads);
  const orderEnd = end(data.leads_ordered);
  const deliveredEnd = end(delivered);
  const segments = [
    ...(data.leads_delivered === null ? [] : [{ colour: colours.kept, label: 'Mijoz olib qolgan', n: delivered }]),
    {
      colour: colours.ordered,
      label: data.leads_delivered === null ? 'Buyurtma chiqqan' : 'Buyurtma bor, olib qolmagan yoki natija kutilmoqda',
      n: remainingOrders,
    },
    { colour: colours.none, label: 'Buyurtma chiqmagan', n: withoutOrder },
  ];
  const max = Math.max(1, ...data.daily.map((d) => d.orders));
  const gap = Math.max(1, Math.ceil(data.daily.length / 7));
  const cards = [
    { label: 'Oylik yangi lidlar', value: number(data.leads), help: 'Faqat Lidlar bo‘limidan', icon: Users },
    { label: 'Oylik jami buyurtmalar', value: number(data.orders), help: 'Lidlar va Baza bo‘yicha', icon: Package },
    {
      label: 'Mijoz olib qolgan',
      value: data.delivered === null ? '—' : number(data.delivered),
      help: demo ? 'Sinovdagi yetkazish natijasi' : 'Yetkazilgan, qaytarilmagan',
      icon: CircleCheck,
    },
    {
      label: 'Buyurtma konversiyasi',
      value: percent === null ? '—' : `${percent}%`,
      help:
        data.delivered === null
          ? 'Yetkazish natijasi ulanmagan'
          : `${number(data.delivered)} ÷ ${number(data.orders)} ta buyurtma`,
      icon: ListFilter,
    },
  ];

  return (
    <>
      <section aria-label="Oylik ko‘rsatkichlar" className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        {cards.map(({ label, value, help, icon: Icon }) => (
          <article key={label} className="ajr-dashboard-panel flex min-w-0 flex-col gap-1 px-3 py-3 sm:px-4">
            <div className="flex items-center justify-between gap-1.5">
              <h2 className="text-xs font-semibold text-subtle sm:text-sm">{label}</h2>
              <Icon className="hidden size-4 shrink-0 text-primary sm:block" aria-hidden />
            </div>
            <div className="text-2xl font-bold tracking-tight tabular-nums sm:text-[1.7rem]" data-monthly-value={label}>
              {value}
            </div>
            <p className="text-xs leading-snug text-subtle">{help}</p>
          </article>
        ))}
      </section>
      {data.delivered === null && (
        <p className="text-xs text-subtle">Yetkazish natijasi ulanmaguncha olib qolish soni va foizi ko‘rsatilmaydi.</p>
      )}
      {data.resolved !== null && data.orders > data.resolved && (
        <p className="text-xs text-subtle">
          {number(data.orders - data.resolved)} ta buyurtmaning yakuniy natijasi hali yo‘q.
        </p>
      )}
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <section className="ajr-dashboard-panel min-w-0 p-4" aria-labelledby="daily-orders-title">
          <div className="flex flex-wrap items-baseline justify-between gap-1">
            <h2 id="daily-orders-title" className="text-base font-bold">
              Kunlik chiqarilgan buyurtmalar
            </h2>
            <span className="text-xs text-subtle">{month} · Toshkent vaqti</span>
          </div>
          <div
            className="relative mt-3"
            role="img"
            aria-label={`Oylik jami ${data.orders} ta buyurtma. Kunlar kesimi pastdagi jadvalda.`}
          >
            <div className="ajr-dashboard-grid pointer-events-none absolute inset-x-0 top-0 h-32" aria-hidden />
            <div className="relative flex items-end gap-[clamp(2px,0.6vw,8px)]" aria-hidden>
              {data.daily.map(({ day, orders }, i) => (
                <div
                  key={day}
                  className="relative min-w-0 flex-1"
                  title={`${day.slice(8)}-${month?.toLowerCase()}: ${orders} ta`}
                >
                  <div className="flex h-32 items-end">
                    <span
                      data-order-day={day}
                      data-order-count={orders}
                      className="ajr-dashboard-bar w-full rounded-t-[4px] bg-primary"
                      style={{ height: orders ? `${(orders / max) * 100}%` : '0px' }}
                    >
                      {orders > 0 && data.daily.length <= 9 && (
                        <span className="block pt-1 text-center text-[11px] font-semibold text-primary-fg">
                          {orders}
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="h-5 pt-1 text-center text-[10px] text-subtle">
                    {i % gap === 0 || (i === data.daily.length - 1 && i % gap > 1) ? Number(day.slice(8)) : ''}
                  </div>
                </div>
              ))}
            </div>
          </div>
          <details className="mt-1 text-xs text-subtle">
            <summary className="cursor-pointer py-1 font-semibold text-primary">Kunlik raqamlar</summary>
            <table className="w-full text-left">
              <thead>
                <tr>
                  <th scope="col">Sana</th>
                  <th scope="col">Buyurtmalar</th>
                </tr>
              </thead>
              <tbody>
                {data.daily.map(({ day, orders }) => (
                  <tr key={day}>
                    <td>
                      {day.slice(8)}-{month?.toLowerCase()}
                    </td>
                    <td>{orders}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </section>
        <section className="ajr-dashboard-panel min-w-0 p-4" aria-labelledby="monthly-flow-title">
          <h2 id="monthly-flow-title" className="text-base font-bold">
            Yangi lidlardan sotuv
          </h2>
          <p className="mt-0.5 text-xs text-subtle">Faqat shu oy kelgan yangi lidlar</p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-4 sm:flex-nowrap sm:justify-start">
            <div
              aria-hidden
              className="relative grid size-28 shrink-0 place-items-center rounded-full"
              style={{
                background: `conic-gradient(${colours.kept} 0 ${deliveredEnd}%, ${colours.ordered} ${deliveredEnd}% ${orderEnd}%, ${colours.none} ${orderEnd}% 100%)`,
              }}
            >
              <div className="grid size-[78px] content-center rounded-full bg-card text-center">
                <strong className="block text-xl tabular-nums">{number(data.leads)}</strong>
                <span className="text-[11px] text-subtle">yangi lid</span>
              </div>
            </div>
            <ul className="w-full min-w-0 flex-1 space-y-2 text-xs" aria-label="Yangi lidlar natijalari">
              {segments.map(({ colour, label, n }) => (
                <li key={label} className="flex items-start gap-1.5">
                  <span className="mt-1 size-2 shrink-0 rounded-full" style={{ background: colour }} aria-hidden />
                  <span className="min-w-0 flex-1">{label}</span>
                  <b className="shrink-0 tabular-nums">{number(n)}</b>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </div>
    </>
  );
}

export function CallQueue({ tasks, now }: { tasks: CallItem[]; now: Date }) {
  return (
    <section className="ajr-dashboard-panel min-w-0 p-4" aria-labelledby="dashboard-calls-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="dashboard-calls-title" className="text-base font-bold">
          Qo‘ng‘iroq vazifalari
        </h2>
        <Link
          href="/vazifalar?qongiroq=1"
          className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
        >
          Vazifalarga o‘tish <ArrowUpRight className="size-3.5" aria-hidden />
        </Link>
      </div>
      {tasks.length === 0 ? (
        <p className="mt-3 text-sm text-subtle">Bugun qo‘ng‘iroq vazifasi yo‘q.</p>
      ) : (
        <ul className="mt-2 divide-y divide-line">
          {tasks.map((t) => (
            <li key={t.id}>
              <Link
                href={`/vazifalar?qongiroq=1#vazifa-${t.id}`}
                className="flex min-h-10 min-w-0 items-center gap-2 rounded-md py-1.5 hover:bg-muted"
              >
                <Phone className="size-3.5 shrink-0 text-primary" aria-hidden />
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{t.full_name ?? TASK_LABEL[t.kind]}</span>
                <span
                  className={
                    t.bucket === 'overdue'
                      ? 'shrink-0 rounded-md bg-danger-soft px-2 py-0.5 text-xs font-semibold text-danger-strong'
                      : 'shrink-0 text-xs text-subtle'
                  }
                >
                  {t.bucket === 'overdue' ? 'Kechikkan · ' : ''}
                  {when(t.due_at, now)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
