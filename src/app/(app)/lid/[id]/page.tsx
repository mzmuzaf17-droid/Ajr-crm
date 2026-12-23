import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react';
import { cookies } from 'next/headers';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ThemeMenu } from '@/components/theme-menu';
import { Avatar, buttonClass, cx } from '@/components/ui';
import {
  Activity,
  Composer,
  TaskList,
  type CardTask,
  type FeedItem,
  type MyTemplate,
} from '@/features/leads/card/activity';
import { CardShortcuts } from '@/features/leads/card/card-keys';
import { CardSplit } from '@/features/leads/card/card-split';
import type { Caution } from '@/features/leads/card/caution-rows';
import { Cautions } from '@/features/leads/card/cautions';
import { OwnerTag, PhoneCopy } from '@/features/leads/card/client-card';
import { ClientInfo } from '@/features/leads/card/client-info';
import { OrderButton, StageBar } from '@/features/leads/card/stage-bar';
import { OrdersLink } from '@/features/leads/card/orders-link';
import { allowedActions } from '@/features/leads/stage-rules';
import { DeliveryPanel, type CourierOption } from '@/features/delivery/delivery-panel';
import { DELIVERY_LABEL, RETURN_REASON_LABEL, type DeliveryState, type ReturnReason } from '@/features/delivery/rules';
import { leadCard, listParams, neighbours, parseFilter, type EventRow } from '@/features/leads/queries';
import { dueCursor, taskLeadHref } from '@/features/tasks/links';
import { callQueue } from '@/features/tasks/queries';
import { DEFAULT_DIAL, dialHref, type DialSettings } from '@/features/telephony/parse';
import { db, requireMe, type Me } from '@/lib/auth';
import { date, duration, dueTone, local, minutesSince, money, time, when } from '@/lib/format';
import { OPEN_STAGES, REASON_LABEL, ROLE_LABEL, TASK_LABEL, type LostReason, type Stage } from '@/lib/labels';
import { CARD_SPLIT_COOKIE, parseSplit } from '@/lib/ui-prefs';

export const metadata = { title: 'Mijoz kartasi' };

type SP = Record<string, string | string[] | undefined>;

function dayLabel(d: Date, now: Date): string {
  const a = local(d);
  const b = local(now);
  const diff = Math.round((Date.UTC(b.y, b.m, b.d) - Date.UTC(a.y, a.m, a.d)) / 86400_000);
  if (diff === 0) return 'Bugun';
  if (diff === 1) return 'Kecha';
  return date(d);
}

/** One line of text for a lead change (the grey rows in the stream). My own changes say "Siz", like my notes. */
function eventText(e: EventRow, sourceName: string, now: Date, meId: string): string {
  const who = e.actor_id === meId ? 'Siz' : (e.actor_name ?? 'Tizim');
  const d = e.data ?? {};
  switch (e.kind) {
    case 'created':
      return `Lid keldi · ${sourceName}${e.note ? ` · “${e.note}”` : ''}`;
    case 'repeat':
      return `Qayta ariza qoldirdi${e.note ? ` · “${e.note}”` : ''}`;
    case 'stage':
    case 'order': {
      // The stages themselves come from `move` (feed below); here only what goes with them.
      const parts: string[] = [];
      if (d.attempt) parts.push(`${String(d.attempt)}-urinish`);
      if (d.reason) parts.push(REASON_LABEL[d.reason as LostReason]);
      if (d.total) parts.push(money(Number(d.total)));
      if (d.due_at) parts.push(`keyingi: ${when(String(d.due_at), now)}`);
      if (e.note) parts.push(`“${e.note}”`);
      parts.push(who);
      return parts.join(' · ');
    }
    case 'phone_viewed':
      return `${d.copy ? 'Raqam nusxalandi' : 'Raqam ochildi'} · ${who}`;
    case 'task_created':
      return `Vazifa: ${e.note ?? ''}${d.due_at ? ` · ${when(String(d.due_at), now)}` : ''} · ${who}`;
    case 'task_done':
      return `Vazifa bajarildi: ${e.note ?? ''} · ${who}`;
    case 'assigned':
      return `Mas’ul: ${e.note ?? '—'} · ${who}`;
    case 'call': {
      const dir = d.direction === 'in' ? 'Kiruvchi' : 'Chiquvchi';
      const st =
        { answered: 'gaplashildi', no_answer: 'javob bermadi', busy: 'band', failed: 'ulanmadi' }[String(d.status)] ??
        '';
      const sec = Number(d.duration ?? 0);
      const len = sec ? ` · ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}` : '';
      return `${dir} qo‘ng‘iroq · ${st}${len} · ${who}`;
    }
    case 'edited':
      return `${e.note ?? 'Ma’lumot o‘zgardi'} · ${who}`;
    case 'delivery': {
      const parts = [`Yetkazish: ${DELIVERY_LABEL[d.delivery as DeliveryState] ?? String(d.delivery)}`];
      if (d.courier) parts.push(`kuryer ${String(d.courier)}`);
      if (d.delivery_date) parts.push(date(String(d.delivery_date)));
      if (d.reason) parts.push(RETURN_REASON_LABEL[d.reason as ReturnReason]);
      if (d.course_end) parts.push(`kurs ${date(String(d.course_end))} gacha`);
      if (e.note) parts.push(`“${e.note}”`);
      parts.push(who);
      return parts.join(' · ');
    }
    default:
      return `${e.kind} · ${who}`;
  }
}

/** The card was not opened from a lead list: no "3 / 57" and no list neighbours. */
const NO_LIST = { index: -1, total: 0, prev: null, next: null };

function feed(events: EventRow[], me: Me, sourceName: string, now: Date): FeedItem[] {
  return events.map((e) => {
    const base = {
      id: e.id,
      day: dayLabel(e.created_at, now),
      time: time(e.created_at),
      at: new Date(e.created_at).toISOString(),
    };
    if (e.kind === 'note') {
      return {
        ...base,
        type: 'note' as const,
        tab: 'izoh' as const,
        text: e.note ?? '',
        author: e.actor_name ?? 'Tizim',
        authorKey: e.actor_id ?? undefined,
        role: e.actor_role ? ROLE_LABEL[e.actor_role as Me['role']] : '',
        roleKey: (e.actor_role as Me['role']) ?? undefined,
        mine: e.actor_id === me.id,
        pinned: !!e.pinned_at,
      };
    }
    if (e.kind === 'call') {
      const rec = typeof e.data?.recording_url === 'string' ? e.data.recording_url : undefined;
      return {
        ...base,
        type: 'event' as const,
        tab: 'qongiroq' as const,
        text: eventText(e, sourceName, now, me.id),
        ...(rec ? { audio: rec } : {}),
      };
    }
    const tab =
      e.kind === 'order' || e.kind === 'delivery'
        ? 'buyurtma'
        : e.kind === 'stage' || e.kind === 'created' || e.kind === 'repeat'
          ? 'etap'
          : 'boshqa';
    return {
      ...base,
      type: 'event' as const,
      tab: tab as FeedItem['tab'],
      text: eventText(e, sourceName, now, me.id),
      ...((e.kind === 'stage' || e.kind === 'order') && e.to_stage
        ? { move: { from: e.from_stage, to: e.to_stage } }
        : {}),
    };
  });
}

/** How long the lead stayed in each stage it already left (stage picker: "✓ 3 kun"). */
function stageSpent(events: EventRow[], created: Date, current: Stage): Partial<Record<Stage, string>> {
  const marks: { stage: Stage; at: number }[] = [{ stage: 'new', at: new Date(created).getTime() }];
  for (const e of events)
    if ((e.kind === 'stage' || e.kind === 'order') && e.to_stage)
      marks.push({ stage: e.to_stage, at: new Date(e.created_at).getTime() });
  const total: Partial<Record<Stage, number>> = {};
  for (let i = 0; i < marks.length - 1; i++)
    total[marks[i]!.stage] = (total[marks[i]!.stage] ?? 0) + (marks[i + 1]!.at - marks[i]!.at) / 60000;
  const out: Partial<Record<Stage, string>> = {};
  for (const [st, min] of Object.entries(total) as [Stage, number][]) if (st !== current) out[st] = duration(min);
  return out;
}

export default async function LeadCardPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SP>;
}) {
  const [me, { id }, sp, jar] = await Promise.all([requireMe(), params, searchParams, cookies()]);
  const split = parseSplit(jar.get(CARD_SPLIT_COOKIE)?.value);
  const f = parseFilter(sp);
  const fromDirectory = sp.from === 'xaridorlar';
  // U27: opened from "Vazifalar" — next and previous follow the calls by time, not the lead list.
  const fromTasks = sp.from === 'vazifalar';
  const data = await db(me, async (tx) => {
    const [card, nav, products, operators, [tel], templates, couriers, cautions] = await Promise.all([
      leadCard(tx, id),
      fromTasks
        ? callQueue(tx, id, dueCursor(sp.due)).then((calls) => ({ ...NO_LIST, calls }))
        : fromDirectory
          ? { ...NO_LIST, calls: null }
          : neighbours(tx, f, id, true).then((n) => ({ ...n, calls: null })),
      tx.q<{ id: string; name: string; price: number }>(
        'select id, name, price from public.products where is_active order by sort, name',
      ),
      me.role === 'operator'
        ? Promise.resolve(undefined)
        : tx.q<{ id: string; name: string }>(
            `select id, full_name as name from public.users where role = 'operator' and is_active order by full_name`,
          ),
      tx.q<{ v: DialSettings | null }>(`select value as v from public.settings where key = 'telephony'`),
      // My own ready notes (RLS: only mine).
      tx.q<MyTemplate>('select id, text from public.note_templates order by created_at, id'),
      // B1: active couriers for "Kuryerga berish".
      tx.q<CourierOption>('select id, full_name from public.couriers where is_active order by full_name'),
      // B3.1: questionnaire answers against the product caution rules.
      tx.q<Caution>('select product_id, kind, status, answer, rule from public.lead_cautions($1)', [id]),
    ]);
    return card
      ? { card, nav, products, operators, dial: tel?.v ?? DEFAULT_DIAL, templates, couriers, cautions }
      : null;
  });
  if (!data) notFound();
  const { card, nav, products, operators, dial, templates, couriers, cautions } = data;
  const { lead, events, profile, items, order, previous, orders, value, tasks, tasksTotal } = card;
  const now = new Date();
  const open = OPEN_STAGES.includes(lead.stage);
  const cardTasks: CardTask[] = tasks.map((t) => {
    const tone = dueTone(t.due_at, now);
    return {
      id: t.id,
      label: t.kind === 'other' ? (t.title ?? TASK_LABEL.other) : TASK_LABEL[t.kind],
      when: when(t.due_at, now),
      due: tone === 'none' ? 'later' : tone,
      canComplete: t.kind === 'other' || !open,
    };
  });
  const moreTasks = tasksTotal - tasks.length;
  const createdBy = events.find((e) => e.kind === 'created')?.actor_id ?? null;
  // An operator only sees own or unassigned leads (RLS), so an owner on their card is the operator.
  const mine = createdBy === me.id ? ('created' as const) : lead.owner_name ? ('assigned' as const) : ('none' as const);

  const qs = listParams(sp);
  const baseParams = new URLSearchParams({ mijoz: lead.customer_id });
  if (typeof sp.bq === 'string' && sp.bq) baseParams.set('q', sp.bq);
  if (typeof sp.bo === 'string' && ['5', '6', '12'].includes(sp.bo)) baseParams.set('oy', sp.bo);
  if (typeof sp.bp === 'string' && /^[1-9]\d{0,5}$/.test(sp.bp)) baseParams.set('sahifa', sp.bp);
  const backHref = fromTasks
    ? '/vazifalar'
    : fromDirectory
      ? `/baza/xaridorlar?${baseParams}`
      : `/${lead.pipeline}${qs.size ? `?${qs}` : ''}`;
  const navHref = (to: string) => `/lid/${to}${qs.size ? `?${qs}` : ''}`;
  const queue = nav.calls;
  const prevCall = queue?.prev ? taskLeadHref(queue.prev.lead_id, queue.prev.due_at) : null;
  const nextCall = queue?.next ? taskLeadHref(queue.next.lead_id, queue.next.due_at) : null;
  const calls =
    events.filter((e) => e.kind === 'call').length ||
    events.filter((e) => e.kind === 'stage' || e.kind === 'order').length;
  const stageFor = duration(minutesSince(lead.stage_changed_at, now));

  const isAdmin = me.role === 'admin';
  const canOrder = allowedActions(lead.stage, isAdmin).includes('confirmed');
  const locked = lead.stage === 'confirmed' && !isAdmin;
  const backLabel = fromTasks
    ? 'Vazifalar'
    : fromDirectory
      ? 'Eski xaridorlar'
      : lead.pipeline === 'baza'
        ? 'Baza'
        : 'Lidlar';

  // One panel on a computer; on a phone each part is its own panel, so the chat can come between them.
  const part =
    'flex min-w-0 shrink-0 flex-col gap-3 p-4 max-lg:rounded-card max-lg:border max-lg:border-panel-line max-lg:bg-card max-lg:shadow-card';
  const next = 'lg:mx-4 lg:border-t lg:border-line lg:px-0';

  const infoBlock = (
    <section key="info" aria-label="Mijoz ma’lumotlari" className={cx(part, next, 'order-4 lg:order-none')}>
      <ClientInfo
        lead={lead.id}
        base={{
          full_name: lead.full_name,
          region: lead.region,
          address: lead.address,
          product_id: lead.product_id,
          product_name: lead.product_name,
          note: lead.note,
          source_name: lead.source_name,
          created: `${date(lead.created_at)}, ${time(lead.created_at)}`,
        }}
        profile={profile}
        products={products}
      />
    </section>
  );
  // Only when there is something to show. A placed order is what to work on next, so it goes above the client data;
  // earlier orders alone stay below it.
  const orderBlock = (order || previous.n > 0) && (
    <section key="order" className={cx(part, next, 'gap-2 lg:order-none', order ? 'order-2' : 'order-5')}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-semibold">{order ? 'Buyurtma' : 'Savdo'}</h2>
        {orders.length > 0 && <OrdersLink n={orders.length} />}
      </div>
      {order && (
        <>
          <ul className="text-[13px]">
            {items.map((i) => (
              <li key={i.name} className="flex justify-between gap-3 py-1">
                <span className="min-w-0 break-words">{i.name}</span>
                <span className="shrink-0 text-subtle">× {i.qty}</span>
              </li>
            ))}
          </ul>
          <div className="flex items-baseline justify-between border-t border-line pt-2">
            <span className="text-xs text-subtle">Jami</span>
            <span className="text-lg font-semibold">{money(order.total)}</span>
          </div>
          {(order.delivery_date || order.address) && (
            <p className="text-xs break-words text-subtle">
              Yetkazish: {order.delivery_date ? date(order.delivery_date) : 'sana yo‘q'}
              {order.address ? ` · ${order.address}` : ''}
            </p>
          )}
          {order.note && <p className="text-xs break-words whitespace-pre-wrap text-subtle">Izoh: {order.note}</p>}
          <DeliveryPanel key={`${order.id}-${order.delivery_version}`} order={order} couriers={couriers} />
        </>
      )}
      {previous.n > 0 && (
        <p className="text-xs text-subtle">
          Oldingi: {previous.n} ta · {money(previous.sum)}
        </p>
      )}
      {value && (
        <p
          className="text-xs text-subtle"
          data-testid="customer-ltv"
          title="Yetkazilgan (puli olingan) buyurtmalar, hamma vaqt"
        >
          Mijoz olgan: <b className="text-fg">{value.deliveries} marta</b> · jami to‘lagan{' '}
          <b className="text-fg">{money(value.ltv)}</b>
        </p>
      )}
      {locked && <p className="text-xs text-subtle">Zakaz tasdiqlangan. Uni faqat admin qaytara oladi.</p>}
    </section>
  );

  const round = 'grid size-11 shrink-0 place-items-center rounded-full bg-muted text-fg hover:brightness-95 lg:size-10';
  const arrow = 'grid size-11 place-items-center rounded-full hover:bg-card lg:h-10 lg:w-8';
  return (
    <div className="flex min-w-0 flex-col gap-2.5 max-lg:overflow-x-clip">
      <StageBar
        lead={{
          id: lead.id,
          stage: lead.stage,
          stage_version: lead.stage_version,
          attempts: lead.attempts,
          product_id: lead.product_id,
          address: lead.address,
          stageFor,
          spent: stageSpent(events, lead.created_at, lead.stage),
        }}
        products={products}
        cautions={cautions}
        isAdmin={isAdmin}
        initial={typeof sp.do === 'string' ? sp.do : undefined}
        back={
          <nav aria-label="Lid navigatsiyasi" className="shrink-0">
            <Link href={backHref} aria-label={backLabel} title={`${backLabel}ga qaytish`} className={round}>
              <ArrowLeft className="size-[18px]" aria-hidden />
            </Link>
          </nav>
        }
      >
        <ThemeMenu
          boxClassName="lg:relative"
          className="grid size-11 shrink-0 place-items-center rounded-full border border-line bg-card text-fg hover:bg-muted lg:size-10"
        />
        {nav.index >= 0 && (
          <nav
            aria-label="Ro‘yxat bo‘yicha"
            className="ml-auto flex shrink-0 items-center rounded-full bg-muted text-[13px] font-semibold lg:px-0.5"
          >
            {nav.prev ? (
              <Link
                href={navHref(nav.prev)}
                aria-label="Ro‘yxatda oldingi"
                aria-keyshortcuts="K"
                title="Oldingi lid (K)"
                className={arrow}
              >
                <ChevronLeft className="size-4" aria-hidden />
              </Link>
            ) : (
              <span className={cx(arrow, 'opacity-35 hover:bg-transparent')}>
                <ChevronLeft className="size-4" aria-hidden />
              </span>
            )}
            <span className="whitespace-nowrap tabular-nums max-sm:hidden">
              {nav.index + 1} / {nav.total}
            </span>
            {nav.next ? (
              <Link
                href={navHref(nav.next)}
                aria-label="Ro‘yxatda keyingi"
                aria-keyshortcuts="J"
                title="Keyingi lid (J)"
                className={arrow}
              >
                <ChevronRight className="size-4" aria-hidden />
              </Link>
            ) : (
              <span className={cx(arrow, 'opacity-35 hover:bg-transparent')}>
                <ChevronRight className="size-4" aria-hidden />
              </span>
            )}
          </nav>
        )}
        {queue && (
          <nav
            aria-label="Qo‘ng‘iroqlar bo‘yicha"
            className="flex min-w-0 items-center gap-1.5 text-[13px] max-lg:basis-full"
          >
            {prevCall && (
              <Link
                href={prevCall}
                aria-label={`Oldingi qo‘ng‘iroq: ${queue.prev!.full_name}`}
                aria-keyshortcuts="K"
                title={`Oldingi qo‘ng‘iroq (K): ${queue.prev!.full_name}`}
                className={round}
              >
                <ChevronLeft className="size-4" aria-hidden />
              </Link>
            )}
            <span data-calls-left className="px-1 whitespace-nowrap text-subtle tabular-nums max-lg:flex-1">
              {/* A small laptop needs the room for the stages; a screen reader still gets the whole line. */}
              <span className="lg:max-2xl:sr-only">Bugunga </span>
              {queue.left ? `yana ${queue.left} ta` : 'boshqa yo‘q'}
            </span>
            {queue.next && nextCall && (
              <Link
                href={nextCall}
                aria-keyshortcuts="J"
                title={`Keyingi qo‘ng‘iroq (J): ${queue.next.full_name}`}
                className={buttonClass(
                  queue.done ? 'primary' : 'outline',
                  'sm',
                  'min-w-0 shrink max-lg:min-h-11 lg:min-h-10 lg:max-w-56',
                )}
              >
                <span className="min-w-0 truncate">
                  Keyingi: {queue.next.full_name}
                  <span className="font-medium lg:max-2xl:hidden"> · {when(queue.next.due_at, now)}</span>
                </span>
                <ChevronRight className="size-4 shrink-0" aria-hidden />
              </Link>
            )}
          </nav>
        )}
      </StageBar>
      <CardShortcuts
        prev={prevCall ?? (nav.prev ? navHref(nav.prev) : null)}
        next={nextCall ?? (nav.next ? navHref(nav.next) : null)}
      />

      <CardSplit
        initial={split}
        left={
          <div className="contents lg:flex lg:min-h-0 lg:min-w-0 lg:flex-col lg:overflow-hidden lg:rounded-card lg:border lg:border-panel-line lg:bg-card lg:shadow-card">
            <div
              role="region"
              aria-label="Mijoz tafsilotlari"
              tabIndex={0}
              className="crm-pane-scroll contents lg:flex lg:min-h-0 lg:min-w-0 lg:flex-1 lg:flex-col lg:overflow-y-auto lg:overscroll-y-contain lg:-outline-offset-2"
            >
              <section aria-label="Mijozning asosiy ma’lumotlari" className={cx(part, 'order-1 lg:order-none')}>
                <div className="flex items-center gap-3">
                  <Avatar name={lead.full_name} size={44} />
                  <div className="min-w-0 flex-1">
                    <h1 className="min-w-0 text-lg leading-snug font-semibold break-words">{lead.full_name}</h1>
                    <div data-card-meta className="text-xs leading-5 text-subtle">
                      <OwnerTag
                        lead={lead.id}
                        mine={mine}
                        operators={me.role === 'operator' ? undefined : operators}
                        name={lead.owner_name}
                        since={
                          lead.assigned_at
                            ? `${when(lead.assigned_at, now)} dan beri · ${duration(minutesSince(lead.assigned_at, now))}`
                            : null
                        }
                      />
                      {' · '}
                      {lead.is_repeat && (
                        <>
                          <span className="font-semibold whitespace-nowrap text-fg">eski mijoz</span>
                          {' · '}
                        </>
                      )}
                      <span
                        data-fact
                        className="whitespace-nowrap"
                        title={
                          lead.first_call_at
                            ? `1-qo‘ng‘iroq kelgandan ${duration((new Date(lead.first_call_at).getTime() - new Date(lead.created_at).getTime()) / 60000)} keyin`
                            : undefined
                        }
                      >
                        {calls} qo‘ng‘iroq
                      </span>
                      {' · '}
                      <span data-fact className="whitespace-nowrap">
                        {duration(minutesSince(lead.created_at, now))} oldin kelgan
                      </span>
                    </div>
                  </div>
                </div>
                <PhoneCopy lead={lead.id} phone={lead.phone_e164} dial={dialHref(lead.phone_e164, dial)} />
                {canOrder && (
                  <div className="lg:hidden">
                    <OrderButton />
                  </div>
                )}
                <Cautions
                  rows={cautions}
                  productIds={order ? items.map((i) => i.product_id) : lead.product_id ? [lead.product_id] : []}
                  products={[
                    ...products,
                    ...items.map((i) => ({ id: i.product_id, name: i.name })),
                    ...(lead.product_id ? [{ id: lead.product_id, name: lead.product_name ?? 'Mahsulot' }] : []),
                  ]}
                  ask={open}
                />
                {lead.lost_reason && (
                  <p className="text-xs break-words text-subtle">
                    Yopilish sababi: <span className="font-semibold text-fg">{REASON_LABEL[lead.lost_reason]}</span>
                    {lead.lost_note ? ` · ${lead.lost_note}` : ''}
                  </p>
                )}
              </section>

              {order && orderBlock}
              {infoBlock}
              {!order && orderBlock}
            </div>
            {canOrder && (
              <div className="shrink-0 border-t border-line p-3 max-lg:hidden">
                <OrderButton />
              </div>
            )}
          </div>
        }
        right={
          <section
            aria-label="Mijoz faoliyati"
            className="order-3 flex max-h-[max(27rem,calc(100dvh-5rem))] min-h-0 min-w-0 flex-col rounded-card border border-panel-line bg-lane lg:order-none lg:h-auto lg:max-h-none"
          >
            <Activity key={lead.id} items={feed(events, me, lead.source_name, now)} orders={orders} />
            <TaskList key={`tasks-${lead.id}`} tasks={cardTasks} more={moreTasks} />
            <Composer key={`composer-${lead.id}`} lead={lead.id} templates={templates} />
          </section>
        }
      />
    </div>
  );
}
