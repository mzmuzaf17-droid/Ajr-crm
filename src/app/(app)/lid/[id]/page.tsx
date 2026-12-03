import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Avatar, Badge } from '@/components/ui';
import { WorkspaceToolbar } from '@/components/workspace-toolbar';
import { Activity, NoteBox, TaskLine, type FeedItem } from '@/features/leads/card/activity';
import { OwnerLine, PhoneCopy, StagePicker } from '@/features/leads/card/client-card';
import { ClientInfo } from '@/features/leads/card/client-info';
import { DeliveryPanel } from '@/features/leads/card/delivery-panel';
import { DELIVERY_LABEL, type DeliveryState } from '@/features/leads/delivery-state';
import { leadCard, neighbours, parseFilter, type EventRow } from '@/features/leads/queries';
import { DEFAULT_DIAL, dialHref, type DialSettings } from '@/features/telephony/parse';
import { db, requireMe, type Me } from '@/lib/auth';
import { date, duration, local, minutesSince, money, time, when } from '@/lib/format';
import {
  REASON_LABEL,
  ROLE_LABEL,
  STAGE_LABEL,
  TASK_LABEL,
  type LostReason,
  type Stage,
  type TaskKind,
} from '@/lib/labels';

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

/** One line of text for a lead change (the grey rows in the stream). */
function eventText(e: EventRow, sourceName: string, now: Date): string {
  const who = e.actor_name ?? 'Tizim';
  const d = e.data ?? {};
  switch (e.kind) {
    case 'created':
      return `Lid keldi · ${sourceName}${e.note ? ` · “${e.note}”` : ''}`;
    case 'repeat':
      return `Qayta ariza qoldirdi${e.note ? ` · “${e.note}”` : ''}`;
    case 'stage':
    case 'order': {
      const parts = [`${e.from_stage ? STAGE_LABEL[e.from_stage] : ''} → ${e.to_stage ? STAGE_LABEL[e.to_stage] : ''}`];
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
    case 'edited': {
      const delivery = typeof d.order_delivery === 'string' && Object.hasOwn(DELIVERY_LABEL, d.order_delivery)
        ? DELIVERY_LABEL[d.order_delivery as DeliveryState] : undefined;
      if (delivery) return `Yetkazish: ${delivery}${e.note ? ` · ${e.note}` : ''} · ${who}`;
      return `${e.note ?? 'Ma’lumot o‘zgardi'} · ${who}`;
    }
    default:
      return `${e.kind} · ${who}`;
  }
}

function feed(events: EventRow[], me: Me, sourceName: string, now: Date): FeedItem[] {
  return events.map((e) => {
    const base = { id: e.id, day: dayLabel(e.created_at, now), time: time(e.created_at), at: new Date(e.created_at).toISOString() };
    if (e.kind === 'note') {
      return {
        ...base,
        type: 'note' as const,
        tab: 'izoh' as const,
        text: e.note ?? '',
        author: e.actor_name ?? 'Tizim',
        authorKey: e.actor_id ?? undefined,
        role: e.actor_role ? ROLE_LABEL[e.actor_role as Me['role']] : '',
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
        text: eventText(e, sourceName, now),
        ...(rec ? { audio: rec } : {}),
      };
    }
    const tab =
      e.kind === 'order' || (e.kind === 'edited' && e.data?.order_delivery)
        ? 'buyurtma'
        : e.kind === 'stage' || e.kind === 'created' || e.kind === 'repeat'
          ? 'etap'
          : 'boshqa';
    return { ...base, type: 'event' as const, tab: tab as FeedItem['tab'], text: eventText(e, sourceName, now) };
  });
}

/** How long the lead stayed in each stage it already left (stage picker: "✓ 3 kun"). */
function stageSpent(events: Pick<EventRow, 'kind' | 'to_stage' | 'created_at'>[], created: Date, current: Stage): Partial<Record<Stage, string>> {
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
  const [me, { id }, sp] = await Promise.all([requireMe(), params, searchParams]);
  const f = parseFilter(sp);
  const fromDirectory = sp.from === 'xaridorlar';
  const data = await db(me, async (tx) => {
    const [card, nav, products, operators, [tel]] = await Promise.all([
      leadCard(tx, id),
      fromDirectory ? { index: -1, total: 0, prev: null, next: null } : neighbours(tx, f, id, true),
      tx.q<{ id: string; name: string; price: number }>(
        'select id, name, price from public.products where is_active order by sort, name',
      ),
      me.role === 'operator'
        ? Promise.resolve(undefined)
        : tx.q<{ id: string; name: string }>(
            `select id, full_name as name from public.users where role = 'operator' and is_active order by full_name`,
          ),
      tx.q<{ v: DialSettings | null }>(`select value as v from public.settings where key = 'telephony'`),
    ]);
    return card ? { card, nav, products, operators, dial: tel?.v ?? DEFAULT_DIAL } : null;
  });
  if (!data) notFound();
  const { card, nav, products, operators, dial } = data;
  const { lead, events, stageEvents, callCount, profile, items, order, previous, task } = card;
  const now = new Date();

  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) if (typeof v === 'string' && ['q','etap','manba','mahsulot','masul','sabab','dan','gacha','view','sahifa','navbat','tartib'].includes(k)) qs.set(k, v);
  const baseParams = new URLSearchParams({ mijoz: lead.customer_id });
  if (typeof sp.bq === 'string' && sp.bq) baseParams.set('q', sp.bq);
  if (typeof sp.bo === 'string' && ['5', '6', '12'].includes(sp.bo)) baseParams.set('oy', sp.bo);
  if (typeof sp.bp === 'string' && /^[1-9]\d{0,5}$/.test(sp.bp)) baseParams.set('sahifa', sp.bp);
  const backHref = fromDirectory ? `/baza/xaridorlar?${baseParams}` : `/${lead.pipeline}${qs.size ? `?${qs}` : ''}`;
  const navHref = (to: string) => `/lid/${to}${qs.size ? `?${qs}` : ''}`;
  const calls = callCount || stageEvents.length;
  const stageFor = duration(minutesSince(lead.stage_changed_at, now));

  return (
    <div className="flex min-w-0 flex-col gap-2 max-lg:overflow-x-clip">
      <WorkspaceToolbar>
        <nav
          aria-label="Lid navigatsiyasi"
          className="inline-flex max-w-full w-fit min-w-0 items-center rounded-lg border border-line text-xs"
        >
          <Link href={backHref} className="inline-flex min-h-10 min-w-0 items-center gap-1 rounded-l-lg px-2 font-semibold text-subtle hover:bg-muted hover:text-fg lg:min-h-7">
            <ArrowLeft className="size-3.5 shrink-0" aria-hidden />
            {fromDirectory ? 'Eski xaridorlar' : lead.pipeline === 'baza' ? 'Baza' : 'Lidlar'}
          </Link>
          {nav.index >= 0 && (
            <span className="flex shrink-0 items-center divide-x divide-line border-l border-line">
              {nav.prev ? (
                <Link
                  href={navHref(nav.prev)}
                  aria-label="Ro‘yxatda oldingi"
                  className="flex h-10 w-9 items-center justify-center lg:h-7 lg:w-7 hover:bg-muted"
                >
                  <ChevronLeft className="size-4" aria-hidden />
                </Link>
              ) : (
                <span className="flex h-10 w-9 items-center justify-center lg:h-7 lg:w-7 opacity-30">
                  <ChevronLeft className="size-4" aria-hidden />
                </span>
              )}
              <span className="inline-flex h-10 items-center px-1.5 whitespace-nowrap text-subtle tabular-nums lg:h-7">
                {nav.index + 1} / {nav.total}
              </span>
              {nav.next ? (
                <Link
                  href={navHref(nav.next)}
                  aria-label="Ro‘yxatda keyingi"
                  className="flex h-10 w-9 items-center justify-center lg:h-7 lg:w-7 hover:bg-muted"
                >
                  <ChevronRight className="size-4" aria-hidden />
                </Link>
              ) : (
                <span className="flex h-10 w-9 items-center justify-center lg:h-7 lg:w-7 opacity-30">
                  <ChevronRight className="size-4" aria-hidden />
                </span>
              )}
            </span>
          )}
        </nav>
      </WorkspaceToolbar>

      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 lg:h-[max(24rem,calc(100dvh-70px))] lg:grid-cols-[minmax(17rem,30%)_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]">
        {/* left: client */}
        <div role="region" aria-label="Mijoz tafsilotlari" tabIndex={0} className="crm-pane-scroll contents lg:flex lg:min-h-0 lg:min-w-0 lg:flex-col lg:gap-3 lg:overflow-y-auto lg:overscroll-y-contain lg:pr-1">
          <section
            aria-label="Mijozning asosiy ma’lumotlari"
            className="order-1 flex min-w-0 shrink-0 flex-col gap-2 rounded-xl border border-line bg-card p-3 lg:order-none"
          >
            <div className="flex items-center gap-3">
              <Avatar name={lead.full_name} size={34} />
              <div className="min-w-0 flex-1">
                <h1 className="text-lg leading-snug font-semibold break-words">{lead.full_name}</h1>
                <p
                  className="text-xs text-subtle"
                  title={
                    lead.first_call_at
                      ? `1-qo‘ng‘iroq kelgandan ${duration((new Date(lead.first_call_at).getTime() - new Date(lead.created_at).getTime()) / 60000)} keyin`
                      : undefined
                  }
                >
                  {calls} qo‘ng‘iroq · {duration(minutesSince(lead.created_at, now))} oldin kelgan
                </p>
              </div>
              {lead.is_repeat && <Badge className="bg-muted text-subtle">eski mijoz</Badge>}
            </div>
            <PhoneCopy lead={lead.id} phone={lead.phone_e164} dial={dialHref(lead.phone_e164, dial)} />
            <OwnerLine
              lead={lead.id}
              operators={me.role === 'operator' ? undefined : operators}
              name={lead.owner_name}
              since={
                lead.assigned_at
                  ? `${when(lead.assigned_at, now)} dan beri · ${duration(minutesSince(lead.assigned_at, now))}`
                  : null
              }
            />
            <StagePicker
              lead={{
                id: lead.id,
                stage: lead.stage,
                stage_version: lead.stage_version,
                attempts: lead.attempts,
                product_id: lead.product_id,
                address: lead.address,
                stageFor,
                spent: stageSpent(stageEvents, lead.created_at, lead.stage),
              }}
              products={products}
              isAdmin={me.role === 'admin'}
              initial={typeof sp.do === 'string' ? sp.do : undefined}
            />
            {lead.lost_reason && (
              <p className="text-xs break-words text-subtle">
                Yopilish sababi: <span className="font-semibold text-fg">{REASON_LABEL[lead.lost_reason]}</span>
                {lead.lost_note ? ` · ${lead.lost_note}` : ''}
              </p>
            )}
          </section>

          <div className="order-3 min-w-0 shrink-0 lg:order-none">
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
          </div>

          <section className="order-4 flex min-w-0 shrink-0 flex-col gap-2 rounded-xl border border-line bg-card p-3.5 lg:order-none">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-sm font-semibold">Buyurtma</h2>
              <span className="text-xs text-subtle">
                Oldingi: {previous.n ? `${previous.n} ta · ${money(previous.sum)}` : 'yo‘q'}
              </span>
            </div>
            {order ? (
              <>
                <DeliveryPanel key={order.id} lead={lead.id} order={order.id} state={order.delivery_state} version={order.delivery_version} />
                <ul className="text-sm">
                  {items.map((i) => (
                    <li key={i.name} className="flex justify-between gap-3 border-b border-line py-1.5">
                      <span className="min-w-0 break-words">{i.name}</span>
                      <span className="shrink-0 text-subtle">× {i.qty}</span>
                    </li>
                  ))}
                </ul>
                <div className="flex items-baseline justify-between">
                  <span className="text-xs text-subtle">Jami</span>
                  <span className="text-lg font-semibold">{money(order.total)}</span>
                </div>
                {(order.delivery_date || order.address) && (
                  <p className="text-xs break-words text-subtle">
                    Yetkazish: {order.delivery_date ? date(order.delivery_date) : 'sana yo‘q'}
                    {order.address ? ` · ${order.address}` : ''}
                  </p>
                )}
                {order.note && (
                  <p className="text-xs break-words whitespace-pre-wrap text-subtle">Izoh: {order.note}</p>
                )}
              </>
            ) : (
              <p className="text-xs text-subtle">Hali zakaz yo‘q — etapdan “Zakaz”ni tanlang.</p>
            )}
          </section>
        </div>

        {/* right: activity */}
        <section
          aria-label="Mijoz faoliyati"
          className="order-2 flex h-[max(27rem,calc(100dvh-5rem))] min-h-0 min-w-0 flex-col overflow-hidden rounded-2xl border border-line bg-card lg:order-none lg:h-auto"
        >
          <Activity
            key={lead.id}
            items={feed(events, me, lead.source_name, now)}
            nextAction={
              <TaskLine
                lead={lead.id}
                task={
                  task
                    ? {
                        id: task.id,
                        label: task.kind === 'other' ? (task.title ?? TASK_LABEL.other) : TASK_LABEL[task.kind as TaskKind],
                        when: when(task.due_at, now),
                        overdue: new Date(task.due_at) < now,
                        canComplete: task.kind === 'other',
                      }
                    : null
                }
              />
            }
          />
          <NoteBox key={lead.id} lead={lead.id} />
        </section>
      </div>
    </div>
  );
}
