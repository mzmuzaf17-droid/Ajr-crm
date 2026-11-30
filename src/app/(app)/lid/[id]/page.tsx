import { notFound } from 'next/navigation';
import { z } from 'zod';
import { LeadCard, type CardData } from '@/features/leads/card/lead-card';
import { operatorList } from '@/features/leads/filters';
import type { LeadRow, LeadTag } from '@/features/leads/types';
import { db, requireMe } from '@/lib/auth';

export const metadata = { title: 'Lid kartochkasi' };

export default async function LeadPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const me = await requireMe();
  const { id } = await params;
  const sp = await searchParams;
  if (!z.uuid().safeParse(id).success) notFound();
  // Opened from the operator's Kanban / Ro'yxat: ‹ › follow that filter and order (AC-102).
  const from = me.role === 'operator' && sp.from ? operatorList(Object.fromEntries(new URLSearchParams(sp.from.slice(0, 600)))) : null;

  const data = await db(me, async (tx) => {
    const [lead] = await tx.q<LeadRow>('select * from public.v_leads where id = $1', [id]);
    if (!lead) return null;
    const [phone] = await tx.q<{ p: string | null }>('select public.get_full_phone($1) as p', [id]);
    const [priv] = await tx.q<{ form_answers: Record<string, unknown> }>(
      'select form_answers from public.lead_private where lead_id = $1',
      [id],
    );
    const items = await tx.q<CardData['items'][number]>(
      `select li.product_id, li.qty, li.price_kind, li.unit_price, p.name, p.color, p.min_price
       from public.lead_items li join public.products p on p.id = li.product_id where li.lead_id = $1 order by p.sort`,
      [id],
    );
    const products = await tx.q<CardData['products'][number]>(
      `select id, name, color, list_price, price_lead, price_standard, price_base, min_price from public.products where is_active order by sort`,
    );
    const reasons = await tx.q<CardData['reasons'][number]>(
      'select id, name, requires_note from public.refuse_reasons where is_active order by sort',
    );
    const regions = await tx.q<{ id: string; name: string }>('select id, name from public.regions order by sort');
    const districts = await tx.q<{ id: string; region_id: string; name: string }>(
      'select id, region_id, name from public.districts order by name',
    );
    const events = await tx.q<CardData['timeline'][number]>(
      `select 'event' as type, e.id, e.kind::text as kind, e.data, e.created_at, e.actor_id, a.full_name as actor_name, null::text as body, '{}'::uuid[] as mentions
       from public.lead_events e left join public.profiles a on a.id = e.actor_id where e.lead_id = $1
       union all
       select 'message', m.id, 'message', '{}'::jsonb, m.created_at, m.author_id, a.full_name, m.body, m.mentions
       from public.messages m left join public.profiles a on a.id = m.author_id where m.lead_id = $1
       order by created_at`,
      [id],
    );
    const tasks = await tx.q<CardData['tasks'][number]>(
      `select t.id, t.kind, t.due_at, t.note, t.assignee_id, p.full_name as assignee_name
       from public.tasks t left join public.profiles p on p.id = t.assignee_id where t.lead_id = $1 and t.status = 'open' order by t.due_at`,
      [id],
    );
    // AC-16: a short summary, also of leads another operator handled (RLS would hide them).
    const previous = await tx.q<CardData['previous'][number]>('select * from public.previous_requests($1)', [id]);
    const staff = await tx.q<{ id: string; full_name: string; role: string; shift: string | null }>(
      `select id, full_name, role::text, shift::text from public.profiles
       where is_active and (room_id = $1 or role in ('admin')) order by full_name`,
      [lead.room_id],
    );
    const apps = await tx.q<{ received_at: Date; source_name: string | null; dedup_result: string }>(
      `select a.received_at, s.name as source_name, a.dedup_result::text from public.lead_applications a
       left join public.sources s on s.id = a.source_id where a.lead_id = $1 order by a.received_at`,
      [id],
    );
    const script = await tx.q<{ id: string; title: string; body: string }>(
      'select id, title, body from public.call_script_steps where is_active order by sort, created_at',
    );
    const allTags = await tx.q<LeadTag>('select id, name, color from public.tags where is_active order by sort, name');
    const nav = from
      ? await tx.q<{ id: string; full_name: string | null; next_task_at: Date | null }>(
          `select v.id, v.full_name, v.next_task_at from public.v_leads v ${from.where} order by ${from.order} limit 500`,
          from.params,
        )
      : me.role === 'operator'
        ? await tx.q<{ id: string; full_name: string | null; next_task_at: Date | null }>(
            'select id, full_name, next_task_at from public.v_queue where assigned_to = auth.uid() order by queue_group, queue_sort limit 500',
          )
        : await tx.q<{ id: string; full_name: string | null; next_task_at: Date | null }>(
            `select id, full_name, next_task_at from public.v_leads where room_id is not distinct from $1 and is_open
             order by created_at desc limit 500`,
            [lead.room_id],
          );
    const [settings] = await tx.q<{ shifts: Record<string, { start: string; end: string }>; ord_pattern: string }>(
      `select (select value from public.app_settings where key = 'shifts') as shifts,
              (select value #>> '{}' from public.app_settings where key = 'ord_pattern') as ord_pattern`,
    );
    const customer = await tx.q<{ full_name: string | null }>('select full_name from public.customers where id = $1', [
      lead.customer_id,
    ]);
    return {
      lead,
      fullPhone: phone?.p ?? null,
      formAnswers: priv?.form_answers ?? null,
      items,
      products,
      reasons,
      regions,
      districts,
      timeline: events,
      tasks,
      previous,
      staff,
      apps,
      nav,
      allTags,
      script,
      shifts: settings?.shifts ?? {},
      ordPattern: settings?.ord_pattern ?? '^ORD-\\d{3,}$',
      customerName: customer[0]?.full_name ?? null,
    };
  });
  if (!data) notFound();

  const idx = data.nav.findIndex((n) => n.id === id);
  const card: CardData = {
    ...data,
    me: { id: me.id, role: me.role, name: me.full_name },
    navIndex: idx,
    navTotal: data.nav.length,
    navFrom: from?.query ?? null,
    prevId: idx > 0 ? data.nav[idx - 1]!.id : null,
    nextLead: idx >= 0 && idx < data.nav.length - 1 ? data.nav[idx + 1]! : idx < 0 ? (data.nav[0] ?? null) : null,
    openPanel: (['callback', 'ordered', 'lost', 'reopen'] as const).find((p) => p === sp.etap) ?? null,
  };
  return <LeadCard data={card} />;
}
