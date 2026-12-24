import { ChevronRight, CircleAlert, Clock, Phone } from 'lucide-react';
import Link from 'next/link';
import { cx } from '@/components/ui';
import { taskLeadHref } from '@/features/tasks/links';
import { dialHref, type DialSettings } from '@/features/telephony/parse';
import { dayTime, dueTone, money, number, shortWhen, when } from '@/lib/format';
import { STAGE_LABEL, stageStyle, type Stage } from '@/lib/labels';
import { formatPhone } from '@/lib/phone';
import { compact } from './chart';
import type { Pay } from './home';
import { panel } from './styles';

const side = 'flex min-w-0 flex-col px-5 pt-4 pb-[18px] @min-[900px]:px-[22px]';
const head = 'text-[15px] leading-5 font-semibold';

function Line({ name, value }: { name: string; value: string }) {
  return (
    <div className="flex h-10 items-center justify-between gap-3 border-t border-line">
      <dt className="text-subtle">{name}</dt>
      <dd className="font-semibold whitespace-nowrap tabular-nums">{value}</dd>
    </div>
  );
}

/** What is left to the goal, and the way done so far. */
function Goal({ label, left, done, goal }: { label: string; left: number; done: number; goal: number }) {
  const pct = goal > 0 ? Math.min(100, Math.floor((100 * done) / goal)) : 0;
  return (
    <div data-goal className="mt-auto border-t border-line pt-3.5">
      <div className="text-subtle">{label}</div>
      <div data-value className="mb-2 text-xl leading-7 font-semibold tabular-nums">
        {money(left)}
      </div>
      <div
        role="img"
        aria-label={`${money(goal)}dan ${money(done)} bajarildi, ${pct}%`}
        className="h-3.5 overflow-hidden rounded-[7px] bg-n-avatar"
      >
        <div
          className="ajr-goal-grow h-full rounded-[7px]"
          style={{ width: `${pct}%`, background: 'var(--chart-main)' }}
        />
      </div>
      <div aria-hidden className="mt-2 flex justify-between text-[13px] text-subtle tabular-nums">
        <span>{number(done)}</span>
        <span>{number(goal)}</span>
      </div>
    </div>
  );
}

/** "Shu oy oyligim" (docs/loyiha.md 4.5): the pay of the month so far and the way to the next bonus. */
export function PayCard({ pay }: { pay: Pay }) {
  return (
    <section data-panel aria-labelledby="pay-title" className={cx(panel, side)}>
      <h2 id="pay-title" className={head}>
        Shu oy oyligim
      </h2>
      <div data-pay-total className="mt-2 mb-2.5 text-[30px] leading-10 font-semibold whitespace-nowrap tabular-nums">
        {money(pay.total)}
      </div>
      <dl>
        <Line name={`Zakazlardan ${pay.percent}%`} value={money(pay.commission)} />
        <Line name="Fiksa" value={money(pay.bonus)} />
      </dl>
      <Goal
        label={`${compact(pay.bonus_amount)} fiksagacha qoldi`}
        left={pay.to_next_bonus}
        done={pay.bonus_step - pay.to_next_bonus}
        goal={pay.bonus_step}
      />
    </section>
  );
}

export interface TeamPlan {
  plan: number;
  sold: number;
  sold_today: number;
  today_needed: number;
}

/** ROP and admin have no pay of their own here: the plan of their operators stands in the same place. */
export function PlanCard({ plan, title }: { plan: TeamPlan; title: string }) {
  return (
    <section data-panel aria-labelledby="plan-title" className={cx(panel, side)}>
      <div className="flex items-center justify-between gap-2">
        <h2 id="plan-title" className={head}>
          {title}
        </h2>
        <More href="/xona">Boshqarish</More>
      </div>
      {plan.plan > 0 ? (
        <>
          <div className="mt-2 mb-2.5 text-[30px] leading-10 font-semibold whitespace-nowrap tabular-nums">
            {Math.round((100 * plan.sold) / plan.plan)}%
          </div>
          <dl>
            <Line name="Bugun kerak" value={money(plan.today_needed)} />
            <Line name="Bugun sotildi" value={money(plan.sold_today)} />
          </dl>
          <Goal label="Rejagacha qoldi" left={Math.max(0, plan.plan - plan.sold)} done={plan.sold} goal={plan.plan} />
        </>
      ) : (
        <p className="mt-2 text-subtle">Shu oy uchun reja hali qo‘yilmagan.</p>
      )}
    </section>
  );
}

function More({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="-mr-2 flex h-9 items-center gap-1 rounded-full px-2 text-[13px] font-semibold whitespace-nowrap text-[var(--link)] hover:underline"
    >
      {children}
      <ChevronRight className="size-3.5" aria-hidden />
    </Link>
  );
}

export interface CallRow {
  id: string;
  lead_id: string;
  full_name: string;
  phone: string;
  stage: Stage;
  due_at: Date;
}
export interface ExpectedRow {
  id: string;
  full_name: string;
  phone: string;
  next_due: Date | null;
}

function ListPanel({
  id,
  title,
  count,
  late,
  more,
  empty,
  children,
}: {
  id: string;
  title: string;
  count: number;
  late?: number;
  more: string;
  empty: string;
  children: React.ReactNode[];
}) {
  return (
    <section
      data-panel
      data-list={id}
      aria-labelledby={`${id}-title`}
      className={cx(
        panel,
        'no-scrollbar flex min-h-0 min-w-0 flex-col overflow-x-hidden px-2 pt-1.5 pb-2.5 @min-[900px]:overflow-y-auto @min-[900px]:px-2.5',
      )}
    >
      <div className="sticky top-0 z-[1] flex min-h-[42px] flex-none items-center gap-2 bg-n-strip pr-1.5 pl-2.5 @min-[900px]:pl-3.5">
        <h2 id={`${id}-title`} className={head}>
          {title}
        </h2>
        <span data-count className="font-semibold text-subtle tabular-nums">
          {number(count)}
        </span>
        {!!late && (
          <span data-late className="text-[13px] whitespace-nowrap text-danger-strong">
            {number(late)} kechikkan
          </span>
        )}
        <span className="ml-auto">
          <More href={more}>Hammasi</More>
        </span>
      </div>
      {children.length === 0 ? (
        <p className="border-t border-line px-2.5 py-4 text-subtle @min-[900px]:px-3.5">{empty}</p>
      ) : (
        // A long list scrolls inside its panel on a computer; a phone shows the first six and "Hammasi".
        <ul className="@max-[899px]:[&>li:nth-child(n+7)]:hidden">{children}</ul>
      )}
    </section>
  );
}

const callBtn =
  'flex size-9 flex-none items-center justify-center rounded-full bg-primary-soft text-primary-strong hover:bg-n-chip touch:size-11';
const nameLink = 'block truncate font-semibold hover:text-primary-strong hover:underline';

function CallLink({ name, phone, dial }: { name: string; phone: string; dial: DialSettings }) {
  return (
    <a href={dialHref(phone, dial)} aria-label={`${name}ga qo‘ng‘iroq qilish`} title="Qo‘ng‘iroq qilish" className={callBtn}>
      <Phone className="size-4" aria-hidden />
    </a>
  );
}

/** "11:30" today, "kecha 17:07", "20-dek, 09:00" */
function shortDue(d: Date, now: Date) {
  const s = shortWhen(d, now);
  if (s === 'kecha' || s === 'ertaga') return when(d, now);
  return s.includes(':') ? s : dayTime(d);
}

export function CallList({
  rows,
  count,
  late,
  now,
  dial,
}: {
  rows: CallRow[];
  count: number;
  late: number;
  now: Date;
  dial: DialSettings;
}) {
  return (
    <ListPanel
      id="calls"
      title="Telefon qilish kerak"
      count={count}
      late={late}
      more="/vazifalar?qongiroq=1"
      empty="Bugun qo‘ng‘iroq qolmadi."
    >
      {rows.map((r) => {
        const isLate = dueTone(r.due_at, now) === 'overdue';
        return (
          <li
            key={r.id}
            className="grid min-h-[62px] grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3.5 border-t border-line pl-2.5 @min-[640px]:min-h-12 @min-[640px]:grid-cols-[minmax(120px,1fr)_142px_130px_118px_auto] @min-[900px]:pr-1.5 @min-[900px]:pl-3.5"
          >
            <span className="min-w-0 @max-[639px]:self-end">
              <Link href={taskLeadHref(r.lead_id, r.due_at)} className={nameLink}>
                {r.full_name}
              </Link>
            </span>
            <span
              data-phone
              className="whitespace-nowrap tabular-nums @max-[639px]:col-start-1 @max-[639px]:row-start-2 @max-[639px]:self-start @max-[639px]:text-[13px] @max-[639px]:text-subtle"
            >
              {formatPhone(r.phone)}
            </span>
            <span className="flex items-center gap-2 text-[13px] whitespace-nowrap @max-[639px]:hidden">
              <span aria-hidden className="size-2 rounded-full" style={{ background: stageStyle(r.stage).dot }} />
              {STAGE_LABEL[r.stage]}
            </span>
            <span className="flex items-center gap-1.5 text-[13px] whitespace-nowrap tabular-nums @max-[639px]:col-start-2 @max-[639px]:row-span-2 @max-[639px]:row-start-1">
              {isLate ? (
                <CircleAlert className="size-3.5 text-danger" role="img" aria-label="Kechikkan" />
              ) : (
                <Clock className="size-3.5 text-subtle" aria-hidden />
              )}
              {shortDue(r.due_at, now)}
            </span>
            <span className="@max-[639px]:col-start-3 @max-[639px]:row-span-2 @max-[639px]:row-start-1">
              <CallLink name={r.full_name} phone={r.phone} dial={dial} />
            </span>
          </li>
        );
      })}
    </ListPanel>
  );
}

export function ExpectedList({
  rows,
  count,
  now,
  dial,
}: {
  rows: ExpectedRow[];
  count: number;
  now: Date;
  dial: DialSettings;
}) {
  return (
    <ListPanel
      id="expected"
      title="Kutilayotgan zakazlar"
      count={count}
      more="/lidlar?view=list&etap=almost"
      empty="“Most zakaz” etapida mijoz yo‘q."
    >
      {rows.map((r) => {
        const isLate = dueTone(r.next_due, now) === 'overdue';
        return (
          <li
            key={r.id}
            className="grid min-h-[62px] grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3.5 border-t border-line pl-2.5 leading-[19px] @min-[900px]:min-h-[54px] @min-[900px]:pr-1.5 @min-[900px]:pl-3"
          >
            <span className="min-w-0">
              <Link href={`/lid/${r.id}`} className={nameLink}>
                {r.full_name}
              </Link>
              <span data-phone className="text-[13px] whitespace-nowrap text-subtle tabular-nums">
                {formatPhone(r.phone)}
              </span>
            </span>
            <span className="flex items-center gap-1.5 text-[13px] whitespace-nowrap tabular-nums">
              {isLate && <CircleAlert className="size-3.5 text-danger" role="img" aria-label="Kechikkan" />}
              {r.next_due ? expectedWhen(r.next_due, now) : 'vaqti yo‘q'}
            </span>
            <CallLink name={r.full_name} phone={r.phone} dial={dial} />
          </li>
        );
      })}
    </ListPanel>
  );
}

/** "bugun 17:30", "ertaga 10:00", else only the day: "27-dek" */
function expectedWhen(d: Date, now: Date) {
  const s = shortWhen(d, now);
  return s.includes(':') || s === 'ertaga' || s === 'kecha' ? when(d, now) : s;
}
