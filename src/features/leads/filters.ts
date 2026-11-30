import { STAGES, type Stage } from '@/lib/labels';

export interface LeadFilter {
  stage: Stage | null;
  source: string | null;
  operator: string | null;
  room: string | null;
  from: string | null;
  to: string | null;
  q: string | null;
  tag: string | null;
  /** One-click presets (S19, AC-113). */
  state: 'vazifasiz' | 'kechikkan' | null;
  period: (typeof PERIODS)[number] | null;
}

export const PERIODS = ['bugun', 'kecha', '7', '30'] as const;

const UUID = /^[0-9a-f-]{36}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function parseFilter(sp: Record<string, string | undefined>): LeadFilter {
  return {
    stage: STAGES.includes(sp.etap as Stage) ? (sp.etap as Stage) : null,
    source: sp.manba && UUID.test(sp.manba) ? sp.manba : null,
    operator: sp.operator === 'none' ? 'none' : sp.operator && UUID.test(sp.operator) ? sp.operator : null,
    room: sp.xona && UUID.test(sp.xona) ? sp.xona : null,
    from: sp.dan && DATE.test(sp.dan) ? sp.dan : null,
    to: sp.gacha && DATE.test(sp.gacha) ? sp.gacha : null,
    q: sp.q?.trim() ? sp.q.trim().slice(0, 60) : null,
    tag: sp.teg && UUID.test(sp.teg) ? sp.teg : null,
    state: sp.holat === 'vazifasiz' || sp.holat === 'kechikkan' ? sp.holat : null,
    period: (PERIODS as readonly string[]).includes(sp.davr ?? '') ? (sp.davr as LeadFilter['period']) : null,
  };
}

/** WHERE clause over v_leads or leads (alias v; same column names) with positional params; "Jami" always counts the whole filter (AC-60). */
export function filterSql(f: LeadFilter, start = 1, base: string[] = []): { where: string; params: unknown[] } {
  const w: string[] = [...base];
  const params: unknown[] = [];
  const add = (sql: string, v: unknown) => {
    params.push(v);
    w.push(sql.replace('?', `$${start + params.length - 1}`));
  };
  if (f.stage) add('v.stage::text = ?', f.stage);
  if (f.source) add('v.source_id = ?::uuid', f.source);
  if (f.operator === 'none') w.push('v.assigned_to is null');
  else if (f.operator) add('v.assigned_to = ?::uuid', f.operator);
  if (f.room) add('v.room_id = ?::uuid', f.room);
  if (f.from) add(`(v.created_at at time zone 'Asia/Tashkent')::date >= ?::date`, f.from);
  if (f.to) add(`(v.created_at at time zone 'Asia/Tashkent')::date <= ?::date`, f.to);
  if (f.q) {
    const digits = f.q.replace(/\D/g, '');
    if (digits.length >= 9) add('v.id in (select public.find_leads_by_phone(?))', f.q);
    else add(`(v.full_name ilike '%' || ? || '%')`, f.q);
  }
  if (f.tag) add('v.id in (select lt.lead_id from public.lead_tags lt where lt.tag_id = ?::uuid)', f.tag);
  // Presets use only table columns, so the same WHERE also counts "Jami" on public.leads.
  if (f.state === 'vazifasiz')
    w.push(
      "(v.stage in ('no_answer', 'callback') and v.assigned_to is not null and not exists (select 1 from public.tasks t where t.lead_id = v.id and t.status = 'open'))",
    );
  if (f.state === 'kechikkan') w.push("exists (select 1 from public.tasks t where t.lead_id = v.id and t.status = 'open' and t.due_at < now())");
  const day = "(v.created_at at time zone 'Asia/Tashkent')::date";
  const today = "(now() at time zone 'Asia/Tashkent')::date";
  if (f.period === 'bugun') w.push(`${day} = ${today}`);
  if (f.period === 'kecha') w.push(`${day} = ${today} - 1`);
  if (f.period === '7') w.push(`${day} >= ${today} - 6`);
  if (f.period === '30') w.push(`${day} >= ${today} - 29`);
  return { where: w.length ? `where ${w.join(' and ')}` : '', params };
}

export function filterQuery(f: LeadFilter, extra: Record<string, string> = {}): string {
  const p = new URLSearchParams();
  if (f.stage) p.set('etap', f.stage);
  if (f.source) p.set('manba', f.source);
  if (f.operator) p.set('operator', f.operator);
  if (f.room) p.set('xona', f.room);
  if (f.from) p.set('dan', f.from);
  if (f.to) p.set('gacha', f.to);
  if (f.q) p.set('q', f.q);
  if (f.tag) p.set('teg', f.tag);
  if (f.state) p.set('holat', f.state);
  if (f.period) p.set('davr', f.period);
  for (const [k, v] of Object.entries(extra)) p.set(k, v);
  return p.toString();
}

export type OperatorView = 'kanban' | 'royxat';

export interface OperatorList {
  view: OperatorView;
  filter: LeadFilter;
  /** Over v_leads or leads (alias v); always the operator's own leads. */
  where: string;
  params: unknown[];
  /** Over v_leads only. The last key (id) keeps the order stable for ‹ › (AC-102). */
  order: string;
  /** Query string of this view + filter: page links and the card's `?from=`. */
  query: string;
}

/** Operator Kanban / Ro'yxat (spec 7.3, S18): the same filter and order for the page, its totals and the card's ‹ ›. */
export function operatorList(sp: Record<string, string | undefined>): OperatorList {
  const view: OperatorView = sp.v === 'kanban' ? 'kanban' : 'royxat';
  const filter: LeadFilter = { ...parseFilter(sp), operator: null, room: null };
  const base = ['v.assigned_to = auth.uid()'];
  if (view === 'kanban') base.push(`(v.stage in ('new', 'no_answer', 'callback') or v.closed_at > now() - interval '7 days')`);
  const { where, params } = filterSql(filter, 1, base);
  return {
    view,
    filter,
    where,
    params,
    order: view === 'kanban' ? 'coalesce(v.next_task_at, v.last_activity_at), v.id' : 'v.is_open desc, v.next_task_at nulls last, v.last_activity_at desc, v.id',
    query: filterQuery(filter, { v: view }),
  };
}
