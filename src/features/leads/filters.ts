import { STAGES, type Stage } from '@/lib/labels';

export interface LeadFilter {
  stage: Stage | null;
  source: string | null;
  operator: string | null;
  room: string | null;
  from: string | null;
  to: string | null;
  q: string | null;
}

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
  };
}

/** WHERE clause over v_leads or leads (alias v; same column names) with positional params; "Jami" always counts the whole filter (AC-60). */
export function filterSql(f: LeadFilter, start = 1): { where: string; params: unknown[] } {
  const w: string[] = [];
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
  for (const [k, v] of Object.entries(extra)) p.set(k, v);
  return p.toString();
}
