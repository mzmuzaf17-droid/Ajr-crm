import type { Tx } from '@/lib/db/driver';
import { LOST_LABEL, type LostKind, type Stage } from '@/lib/labels';

/**
 * S19 analytics (D-38; AC-110, AC-111, AC-112). One SQL per block, over the read views
 * (v_lead_speed, v_stage_spans, v_leads); RLS of the caller applies. The report page and the
 * DB tests call these same functions.
 */
export interface Period {
  /** First day, YYYY-MM-DD in Asia/Tashkent; leads created (or closed, for lost reasons) from this day. */
  from: string;
  room: string | null;
}

export type Range = 'kun7' | 'kun30' | 'oy';

/** First day of the range in Asia/Tashkent. */
export function rangeStart(range: Range, today: string): string {
  const d = new Date(`${today}T00:00:00Z`);
  if (range === 'oy') return `${today.slice(0, 8)}01`;
  d.setUTCDate(d.getUTCDate() - (range === 'kun7' ? 6 : 29));
  return d.toISOString().slice(0, 10);
}

/** Whole-number shares that add up to exactly 100 (largest remainder). */
export function sharesTo100(counts: number[]): number[] {
  const total = counts.reduce((a, b) => a + b, 0);
  if (total === 0) return counts.map(() => 0);
  const raw = counts.map((c) => (100 * c) / total);
  const out = raw.map(Math.floor);
  const order = raw.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0]);
  const missing = 100 - out.reduce((a, b) => a + b, 0);
  for (let k = 0; k < missing; k++) out[order[k]![1]]! += 1;
  return out;
}

interface SpeedRow {
  leads: number;
  contacted: number;
  notContacted: number;
  within15: number;
  median: number | null;
  avg: number | null;
}

const SPEED_COLS = `count(*)::int as leads,
  count(*) filter (where s.work_minutes is not null)::int as contacted,
  count(*) filter (where s.work_minutes is null)::int as "notContacted",
  count(*) filter (where s.work_minutes <= 15)::int as within15,
  round((percentile_cont(0.5) within group (order by s.work_minutes))::numeric, 1)::float as median,
  round(avg(s.work_minutes), 1)::float as avg`;
const IN_PERIOD = `(s.created_at at time zone 'Asia/Tashkent')::date >= $1::date and ($2::uuid is null or s.room_id = $2::uuid)`;

/** AC-110: time from arrival to the first call attempt, in working minutes. */
export async function speedToLead(tx: Tx, p: Period) {
  const [total] = await tx.q<SpeedRow>(`select ${SPEED_COLS} from public.v_lead_speed s where ${IN_PERIOD}`, [
    p.from,
    p.room,
  ]);
  const byOperator = await tx.q<SpeedRow & { id: string; name: string }>(
    `select s.assigned_to as id, pr.full_name as name, ${SPEED_COLS}
     from public.v_lead_speed s join public.profiles pr on pr.id = s.assigned_to
     where ${IN_PERIOD} group by s.assigned_to, pr.full_name order by median nulls last, name`,
    [p.from, p.room],
  );
  return { total: total!, byOperator };
}

export interface FunnelStage {
  stage: Stage;
  entered: number;
  still: number;
  moved: number;
  lost: number;
  avgMinutes: number | null;
}

const ORDER: Stage[] = ['new', 'no_answer', 'callback', 'ordered', 'lost'];

/** AC-111: per stage — how many stays, how many moved on, were lost, are still there; average time in stage. */
export async function funnel(tx: Tx, p: Period) {
  const rows = await tx.q<FunnelStage>(
    `select s.stage::text as stage, count(*)::int as entered,
            count(*) filter (where s.left_at is null)::int as still,
            count(*) filter (where s.left_at is not null and s.next_stage <> 'lost')::int as moved,
            count(*) filter (where s.next_stage = 'lost')::int as lost,
            round((avg(extract(epoch from coalesce(s.left_at, now()) - s.entered_at) / 60)
                   filter (where s.stage not in ('ordered', 'lost')))::numeric)::float as "avgMinutes"
     from public.v_stage_spans s
     where (s.lead_created_at at time zone 'Asia/Tashkent')::date >= $1::date and ($2::uuid is null or s.room_id = $2::uuid)
     group by s.stage`,
    [p.from, p.room],
  );
  const stages = ORDER.map((st) => rows.find((r) => r.stage === st)).filter((r): r is FunnelStage => !!r);
  const worst = stages.filter((s) => s.stage !== 'lost').sort((a, b) => b.lost - a.lost)[0];
  return { stages, worst: worst && worst.lost > 0 ? worst : null };
}

/** AC-112: lost leads by reason (refusal reasons by name, other kinds by their label), shares add up to 100.
 * Counted on the table (cheap at 100 000 leads), like every "Jami". */
export async function lostReasons(tx: Tx, p: Period) {
  const rows = await tx.q<{ kind: LostKind; reason: string | null; n: number }>(
    `select l.lost_kind::text as kind, case when l.lost_kind = 'refused' then rr.name end as reason, count(*)::int as n
     from public.leads l left join public.refuse_reasons rr on rr.id = l.refuse_reason_id
     where l.stage = 'lost' and (coalesce(l.closed_at, l.created_at) at time zone 'Asia/Tashkent')::date >= $1::date
       and ($2::uuid is null or l.room_id = $2::uuid)
     group by 1, 2 order by n desc`,
    [p.from, p.room],
  );
  const shares = sharesTo100(rows.map((r) => r.n));
  return {
    total: rows.reduce((a, r) => a + r.n, 0),
    rows: rows.map((r, i) => ({
      label: r.kind === 'refused' ? (r.reason ?? 'Sababsiz') : LOST_LABEL[r.kind],
      kind: r.kind,
      n: r.n,
      pct: shares[i]!,
    })),
  };
}
