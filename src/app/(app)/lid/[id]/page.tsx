import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { ChatButton } from '@/features/chat/chat-button';
import type { CourierOption } from '@/features/delivery/order-actions';
import { FIX_REASON_LABEL, orderStatus, orderStep, pathSteps, type PathOrder } from '@/features/delivery/rules';
import { CardBody, CardOrder } from '@/features/leads/card/card';
import { CardProvider } from '@/features/leads/card/card-context';
import { CardShortcuts } from '@/features/leads/card/card-keys';
import { CAUTION_LABEL } from '@/features/leads/card/caution-rows';
import { ClientFacts, type Facts } from '@/features/leads/card/client-facts';
import { joinAnswers, speakTo } from '@/features/leads/card/client-fields';
import { ClientPanel } from '@/features/leads/card/client-panel';
import { buildFeed } from '@/features/leads/card/feed';
import { CardHead, CardNav, CardTop } from '@/features/leads/card/head';
import { OrderMore, OrderPath } from '@/features/leads/card/order-path';
import type { MyTemplate } from '@/features/leads/card/quick-notes';
import { colleagues, firstName, type StaffRow } from '@/features/leads/card/talk';
import { WorkPanel } from '@/features/leads/card/work-panel';
import { askNote } from '@/features/leads/prices';
import {
  leadCard,
  leadCautions,
  listParams,
  myChat,
  neighbours,
  openLead,
  orderStartOf,
  parseFilter,
  prepayAdvice,
  priceTable,
  salesScripts,
  type CustomerOrder,
  type EventRow,
} from '@/features/leads/queries';
import { allowedActions, type Action } from '@/features/leads/stage-rules';
import type { Objection } from '@/features/objections/objections';
import { RESULT_LABEL } from '@/features/tasks/course';
import { dueCursor, taskLeadHref } from '@/features/tasks/links';
import { callQueue } from '@/features/tasks/queries';
import { DEFAULT_DIAL, dialHref, type DialSettings } from '@/features/telephony/parse';
import { db, requireMe } from '@/lib/auth';
import { date, duration, minutesSince, money, time, when } from '@/lib/format';
import { OPEN_STAGES, STAGES, TASK_LABEL, type Stage } from '@/lib/labels';
import { CARD_SPLIT_COOKIE, parseSplit } from '@/lib/ui-prefs';

export const metadata = { title: 'Mijoz kartasi' };

type SP = Record<string, string | string[] | undefined>;

/** Stages that need an answer; a link may ask for one (`?do=callback`). */
const ASKED = STAGES.filter((s): s is Action => !['new', 'no_answer', 'confirmed'].includes(s));

/** The card was not opened from a lead list: no "3 / 57" and no list neighbours. */
const NO_LIST = { index: -1, total: 0, prev: null, next: null };

/** How long the lead stayed in each stage it already left (under the names of the stages). */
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

const statusOf = (o: CustomerOrder) =>
  orderStatus({
    approval: o.approval,
    state: o.delivery_state,
    fix: o.approval_reason,
    reason: o.return_reason,
    courier: o.courier_name,
  });
/** "Sedana Oil 2 / 4" */
const taken = (items: { name: string; qty: number; taken: number | null }[]) =>
  items.map((i) => `${i.name} ${i.taken ?? i.qty} / ${i.qty}`).join(', ');

/** The client card (U31): the approved picture in docs/design/kartochka, in the three looks. */
export default async function LeadCardPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SP>;
}) {
  const [me, { id }, sp, jar] = await Promise.all([requireMe(), params, searchParams, cookies()]);
  const f = parseFilter(sp);
  const fromDirectory = sp.from === 'xaridorlar';
  // U27: opened from "Vazifalar" — next and previous follow the calls by time, not the lead list.
  const fromTasks = sp.from === 'vazifalar';
  const data = await db(me, async (tx) => {
    const { own, invited } = await openLead(tx, id);
    if (!own && !invited) return null;
    const [
      card,
      nav,
      products,
      staff,
      [tel],
      templates,
      couriers,
      cautions,
      scripts,
      chat,
      objections,
      returns,
      prices,
    ] = await Promise.all([
      leadCard(tx, id),
      !own || fromDirectory
        ? { ...NO_LIST, calls: null }
        : fromTasks
          ? callQueue(tx, id, dueCursor(sp.due)).then((calls) => ({ ...NO_LIST, calls }))
          : neighbours(tx, f, id, true).then((n) => ({ ...n, calls: null })),
      tx.q<{ id: string; name: string; price: number }>(
        'select id, name, price from public.products where is_active order by sort, name',
      ),
      tx.q<StaffRow>('select * from public.staff_list()'),
      tx.q<{ v: DialSettings | null }>(`select value as v from public.settings where key = 'telephony'`),
      // My own ready notes (RLS: only mine).
      tx.q<MyTemplate>('select id, text from public.note_templates order by created_at, id'),
      // B1: active couriers for "Kuryerga berish".
      tx.q<CourierOption>('select id, full_name from public.couriers where is_active order by full_name'),
      own ? leadCautions(tx, id) : [],
      salesScripts(tx),
      myChat(tx),
      // B3.3: ready answers; the card shows those of the lead's product and the general ones.
      tx.q<Objection>(
        'select id, product_id, question, answer from public.product_objections order by sort, created_at',
      ),
      own ? prepayAdvice(tx, id) : null,
      priceTable(tx),
    ]);
    return card
      ? {
          own,
          card,
          nav,
          products,
          staff,
          dial: tel?.v ?? DEFAULT_DIAL,
          templates,
          couriers,
          cautions,
          scripts,
          chat,
          objections,
          returns,
          prices,
        }
      : null;
  });
  if (!data) notFound();
  const { own, card, nav, products, dial, templates, couriers, cautions, scripts, chat, objections, returns, prices } =
    data;
  const { lead, events, profile, items, order, orders, value, tasks, contacts, summaries } = card;
  const now = new Date();
  const staff = colleagues(data.staff);
  const isAdmin = me.role === 'admin';
  const allowed = own ? allowedActions(lead.stage, isAdmin, order?.delivery_state ?? null) : [];
  const canOrder = allowed.includes('confirmed');
  const ownerName = !lead.owner_id
    ? null
    : lead.owner_id === me.id
      ? 'Siz'
      : (staff.find((s) => s.id === lead.owner_id)?.name ?? firstName(lead.owner_name ?? ''));

  /* ---- where the arrows and the way back lead ---- */
  const qs = listParams(sp);
  const baseParams = new URLSearchParams({ mijoz: lead.customer_id });
  if (typeof sp.bq === 'string' && sp.bq) baseParams.set('q', sp.bq);
  if (typeof sp.bo === 'string' && ['5', '6', '12'].includes(sp.bo)) baseParams.set('oy', sp.bo);
  if (typeof sp.bp === 'string' && /^[1-9]\d{0,5}$/.test(sp.bp)) baseParams.set('sahifa', sp.bp);
  const back = fromTasks
    ? { href: '/vazifalar', label: 'Vazifalar' }
    : fromDirectory
      ? { href: `/baza/xaridorlar?${baseParams}`, label: 'Eski xaridorlar' }
      : {
          href: `/${lead.pipeline}${qs.size ? `?${qs}` : ''}`,
          label: lead.pipeline === 'baza' ? 'Baza' : 'Lidlar',
        };
  const navHref = (to: string | null) => (to ? `/lid/${to}${qs.size ? `?${qs}` : ''}` : null);
  const queue = nav.calls;
  const callHref = (c: { lead_id: string; due_at: Date } | null) => (c ? taskLeadHref(c.lead_id, c.due_at) : null);
  const prevHref = queue ? callHref(queue.prev) : navHref(nav.prev);
  const nextHref = queue ? callHref(queue.next) : navHref(nav.next);

  /* ---- what the panels show ---- */
  const risks = Object.fromEntries(
    cautions
      .filter((c) => c.status === 'warn' && (c.product_id === null || c.product_id === lead.product_id))
      .sort((a, b) => Number(!!a.product_id) - Number(!!b.product_id))
      .map((c) => [
        c.kind,
        `Ehtiyot bo‘ling: ${CAUTION_LABEL[c.kind].toLowerCase()}. ${c.rule ?? 'Avval shifokor bilan maslahatlashsin'}`,
      ]),
  );
  const facts: Facts = {
    problem: joinAnswers(profile?.problem, profile?.since),
    for_whom: profile?.for_whom ?? '',
    age: joinAnswers(profile?.age, profile?.gender),
    product_id: lead.product_id ?? '',
    product: lead.product_name ?? '',
    allergy: profile?.allergy ?? '',
    chronic: profile?.chronic ?? '',
    pregnancy: profile?.pregnancy ?? '',
    previous_product: profile?.previous_product ?? '',
    man: profile?.gender === 'erkak',
    marked: profile?.illnesses ?? {},
    region: lead.region ?? '',
    district: lead.district ?? '',
    address: lead.address ?? '',
    source: lead.source_name ?? '',
    came: `${date(lead.created_at)}, ${time(lead.created_at)}`,
    owner: ownerName ?? '',
    risks,
    returns,
  };
  const goods = (items: { name: string; qty: number }[]) => items.map((i) => `${i.name} × ${i.qty}`).join(', ');
  const newest = orders[0];
  const last = newest
    ? {
        sum: money(newest.total),
        state: statusOf(newest),
        items: goods(newest.items),
      }
    : null;
  /* ---- "Zakaz yo‘li" (B1.4) ---- */
  const path: PathOrder | null = order && {
    id: order.id,
    version: order.delivery_version,
    approval: order.approval,
    state: order.delivery_state,
    fix: order.approval_reason,
    fix_note: order.approval_note,
    total: order.total,
    taken_total: order.taken_total,
    courier_id: order.courier_id,
    courier_name: order.courier_name,
    delivery_date: order.delivery_date,
    reason: order.return_reason,
    items,
  };
  const step = path && orderStep(path.approval, path.state);
  const steps =
    path && order && lead.stage === 'confirmed'
      ? pathSteps(path, me.role, {
          approved: [
            order.approved_by_name && firstName(order.approved_by_name),
            order.approved_at && when(order.approved_at, now),
          ]
            .filter(Boolean)
            .join(', '),
          day: path.delivery_date ? date(path.delivery_date) : '',
          money: money(path.taken_total ?? path.total),
        })
      : [];
  // What the order window may correct; the database decides again (update_order).
  const fixable = own && steps.length > 0 && (step === 'waiting' || step === 'rejected' || step === 'lost');
  const before = orders.some((o) => o.lead_id !== lead.id);
  const greeting = speakTo(lead.full_name, profile?.gender);

  // In the client panel, and on a phone above the stages.
  const top = (
    <CardTop
      back={back}
      chat={<ChatButton />}
      nav={
        queue ? (
          <CardNav
            label="Qo‘ng‘iroqlar bo‘yicha"
            text={queue.left ? `Bugun yana ${queue.left} ta` : 'Bugun boshqa yo‘q'}
            hint={queue.next ? `Keyingi: ${queue.next.full_name}, ${when(queue.next.due_at, now)}` : undefined}
            left={queue.left}
            prev={{ href: prevHref, label: `Oldingi qo‘ng‘iroq: ${queue.prev?.full_name ?? ''}` }}
            next={{ href: nextHref, label: `Keyingi qo‘ng‘iroq: ${queue.next?.full_name ?? ''}` }}
          />
        ) : (
          nav.index >= 0 && (
            <CardNav
              label="Lidlar bo‘yicha"
              text={`${nav.index + 1} / ${nav.total}`}
              prev={{ href: prevHref, label: 'Oldingi lid' }}
              next={{ href: nextHref, label: 'Keyingi lid' }}
            />
          )
        )
      }
    />
  );

  return (
    <CardProvider
      key={lead.id}
      lead={{
        id: lead.id,
        name: lead.full_name,
        phone: lead.phone_e164,
        stage: lead.stage,
        version: lead.stage_version,
        me: me.id,
        role: me.role,
        own,
        allowed,
        fix: fixable && path ? { order: path.id, version: path.version } : null,
      }}
      unread={chat.some((t) => t.lead === lead.id && t.unread)}
      startOrder={sp.do === 'confirmed' && canOrder}
      startAsk={ASKED.find((s) => s === sp.do && allowed.includes(s)) ?? null}
    >
      <div data-card-page className="kc relative flex min-h-dvh flex-col text-[14px] leading-[1.45]">
        <CardShortcuts prev={prevHref} next={nextHref} />
        <CardHead
          stageFor={duration(minutesSince(lead.stage_changed_at, now))}
          attempts={lead.attempts}
          spent={stageSpent(events, lead.created_at, lead.stage)}
          won={
            step === 'won' && steps.length && order?.delivered_at
              ? duration(minutesSince(order.delivered_at, now))
              : null
          }
          top={top}
        />
        {path && (
          <OrderPath
            order={path}
            steps={steps}
            note={step === 'rejected' ? path.fix_note : null}
            price={
              own && step === 'waiting' && me.role !== 'operator' && order && askNote(order, lead.pipeline)
                ? `${money(order.total)} · ${askNote(order, lead.pipeline)}`
                : null
            }
            couriers={couriers}
          />
        )}
        <CardBody
          initial={parseSplit(jar.get(CARD_SPLIT_COOKIE)?.value)}
          left={
            <ClientPanel
              dial={dialHref(lead.phone_e164, dial)}
              kind={before ? 'Eski mijoz' : 'Yangi mijoz'}
              owner={{ id: lead.owner_id, name: ownerName, tasks: tasks.length }}
              staff={staff}
              contacts={contacts.map((c) => ({ ...c, dial: dialHref(c.phone, dial) }))}
              facts={facts}
              products={products}
              last={last}
              orders={orders.length}
              canOrder={canOrder}
              ownOrder={own && !!order}
              top={top}
            />
          }
          right={
            <WorkPanel
              days={buildFeed({
                events,
                me: me.id,
                staff,
                source: lead.source_name ?? 'manba noma’lum',
                orders,
                summaries,
                now,
              })}
              tasks={tasks.map((t) => ({
                id: t.id,
                title: t.title ?? TASK_LABEL[t.kind],
                due: t.due_at.toISOString(),
                course: t.course,
                // A manager sees who has to do it; an operator, who asked for it.
                meta:
                  me.role !== 'operator'
                    ? t.assignee_name
                      ? firstName(t.assignee_name)
                      : 'Mas’ul yo‘q'
                    : t.created_by && t.created_by !== me.id && t.created_by_name
                      ? `${firstName(t.created_by_name)} qo‘ygan`
                      : '',
              }))}
              staff={staff.filter((s) => s.id !== me.id)}
              templates={templates}
              scripts={scripts.map((s) => ({ ...s, greeting: s.greeting.replaceAll('{ism}', greeting) }))}
              owner={{ id: lead.owner_id, name: lead.owner_name && firstName(lead.owner_name) }}
              health={{
                problem: profile?.problem ?? '',
                gender: profile?.gender ?? null,
                age: profile?.age ?? null,
                // An answer that is not a plain "no" (B3.1).
                pregnant: cautions.some((c) => c.kind === 'pregnancy' && c.status === 'warn'),
                allergy: cautions.find((c) => c.kind === 'allergy' && c.status === 'warn')?.answer ?? '',
                chronic: cautions.find((c) => c.kind === 'chronic' && c.status === 'warn')?.answer ?? '',
                marked: profile?.illnesses ?? {},
                products: products.map((p) => ({
                  id: p.id,
                  name: p.name,
                  rules: cautions.flatMap((c) =>
                    c.product_id === p.id && c.status === 'warn' && c.rule ? [c.rule] : [],
                  ),
                })),
                chosen: lead.product_id,
                objections: OPEN_STAGES.includes(lead.stage) ? objections : [],
                answers: profile?.answers ?? {},
                missing: { allergy: !profile?.allergy, chronic: !profile?.chronic },
              }}
              orders={orders.map((o) => ({
                id: o.id,
                day: date(o.at),
                items: goods(o.items),
                address: joinAnswers(
                  o.address,
                  o.delivery_date && o.delivery_state !== 'delivered' ? date(o.delivery_date) : null,
                ),
                step: orderStep(o.approval, o.delivery_state),
                status: statusOf(o),
                sum: money(o.total),
                own: o.id === order?.id,
              }))}
              value={
                value && value.deliveries > 1
                  ? `Mijoz olgan: ${value.deliveries} marta, jami to‘lagan ${money(value.ltv)}`
                  : null
              }
              canOrder={canOrder}
              delivery={
                order && path && own && steps.length ? (
                  <div className="flex flex-col gap-2 border-t border-line pt-2.5 empty:hidden">
                    {order.courier_name && step !== 'give' && (
                      <p className="text-[13px] break-words text-subtle">
                        Kuryer: {[order.courier_name, order.courier_phone].filter(Boolean).join(' · ')}
                      </p>
                    )}
                    {step === 'won' && order.taken_total !== null && order.taken_total !== order.total && (
                      <p className="text-[13px]">
                        Bir qismini oldi: {taken(items)}. Olingan pul: {money(order.taken_total)}
                      </p>
                    )}
                    {step === 'won' && order.course_end && (
                      <p className="text-[13px] text-success-strong" data-testid="course-end">
                        Kurs tugashi: {date(order.course_end)}
                      </p>
                    )}
                    {step === 'won' && order.result && (
                      <p className="text-[13px] break-words" data-testid="course-result">
                        Natija qo‘ng‘irog‘i:{' '}
                        <b className={order.result === 'complaint' ? 'font-semibold text-danger' : 'font-semibold'}>
                          {RESULT_LABEL[order.result].toLowerCase()}
                        </b>
                        {order.result_note && `. “${order.result_note}”`}
                      </p>
                    )}
                    <OrderMore order={path} couriers={couriers} />
                  </div>
                ) : null
              }
              info={<ClientFacts lead={lead.id} facts={facts} products={products} last={last} orders={orders.length} />}
            />
          }
        />
      </div>
      <CardOrder
        start={orderStartOf(lead, profile, newest?.address ?? null, cautions, returns, prices)}
        fix={
          fixable && order
            ? {
                items,
                address: order.address ?? '',
                delivery_date: order.delivery_date,
                note: order.note ?? '',
                format: order.price_format,
                why:
                  step === 'rejected' && order.approval_reason
                    ? `ROP: ${FIX_REASON_LABEL[order.approval_reason].toLowerCase()}ni tuzating${order.approval_note ? `. “${order.approval_note}”` : ''}`
                    : null,
              }
            : null
        }
        products={products}
      />
    </CardProvider>
  );
}
