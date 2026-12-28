import 'server-only';
import type { Tx } from '@/lib/db';
import type { Stage, TaskKind } from '@/lib/labels';
import type { CourseStep } from './course';

export type Bucket = 'overdue' | 'today' | 'later';
export interface TaskRow {
  id: string;
  lead_id: string | null;
  kind: TaskKind;
  title: string | null;
  due_at: Date;
  bucket: Bucket;
  stage: Stage | null;
  full_name: string | null;
  product_name: string | null;
  /** The lead's data for calling and saving the result on the spot; null for a personal task. */
  phone: string | null;
  stage_version: number | null;
  product_id: string | null;
  address: string | null;
  last_note: string | null;
  /** "Ko‘tarmadi" in a row (v_leads); `calls` and `answered` come from the telephony and stay 0 without it. */
  attempts: number | null;
  calls: number;
  answered: number;
  /** B2.4, B2.5: a call planned by the delivery of an order */
  course: CourseStep | null;
}
export type TaskFilter = 'all' | 'calls' | 'other';
export interface TaskCounts {
  /** the chosen filter, by group */
  bucket: Record<Bucket, number>;
  /** the tabs */
  filter: Record<TaskFilter, number>;
  /** finished today, and with those still to do by tonight: both over all kinds */
  done: number;
  plan: number;
}

/** Tasks that end with a call result (the same ones as the "Qo‘ng‘iroqlar" filter). */
const CALLS = `kind in ('call', 'retry', 'callback')`;

/** "Vazifalar": the queue by due time, up to 150 of each group, and the full counts. */
export async function taskBoard(tx: Tx, filter: TaskFilter): Promise<{ rows: TaskRow[]; counts: TaskCounts }> {
  const [rows, open, [today]] = await Promise.all([
    tx.q<TaskRow>(
      `select x.id, x.lead_id, x.kind, x.title, x.due_at, x.bucket, x.stage, x.full_name, x.product_name,
         l.phone_e164 as phone, l.stage_version, l.product_id, l.address, l.attempts,
         coalesce(n.note, l.note) as last_note, coalesce(k.calls, 0) as calls, coalesce(k.answered, 0) as answered,
         v.step as course
       from (
         select *, row_number() over (partition by bucket order by due_at, id) as rn
         from public.v_tasks where $1 = 'all' or (${CALLS}) = ($1 = 'calls')
       ) x left join public.v_leads l on l.id = x.lead_id
       left join public.v_course_tasks v on v.task_id = x.id
       left join lateral (
         select e.note from public.v_lead_events e
         where e.lead_id = x.lead_id and e.kind = 'note' and e.note is not null
         order by e.created_at desc, e.id desc limit 1
       ) n on true
       left join lateral (select v.calls, v.answered from public.v_lead_calls v where v.lead_id = x.lead_id) k on true
       where x.rn <= 150 order by x.due_at, x.id`,
      [filter],
    ),
    tx.q<{ bucket: Bucket; is_call: boolean; n: number }>(
      `select bucket, ${CALLS} as is_call, count(*)::int as n from public.v_tasks group by 1, 2`,
    ),
    tx.q<{ n: number }>('select count(*)::int as n from public.v_tasks_done_today'),
  ]);
  const done = today!.n;
  const counts: TaskCounts = {
    bucket: { overdue: 0, today: 0, later: 0 },
    filter: { all: 0, calls: 0, other: 0 },
    done,
    plan: done,
  };
  for (const r of open) {
    const kind = r.is_call ? 'calls' : 'other';
    counts.filter.all += r.n;
    counts.filter[kind] += r.n;
    if (filter === 'all' || filter === kind) counts.bucket[r.bucket] += r.n;
    if (r.bucket !== 'later') counts.plan += r.n;
  }
  return { rows, counts };
}

export interface QueueStep {
  lead_id: string;
  full_name: string;
  due_at: Date;
}
export interface CallQueue {
  prev: QueueStep | null;
  next: QueueStep | null;
  /** Calls due now or today, without this lead. */
  left: number;
  /** The call this card was opened for is finished or moved. */
  done: boolean;
}

/**
 * The calls before and after a lead, by due time (U27). `cursor` is the due time of the call the card was opened for.
 * It stays in the address, so after a result is saved (the lead's next call moves away) "next" is still the next one.
 */
export async function callQueue(tx: Tx, lead: string, cursor: string | null): Promise<CallQueue> {
  const [row] = await tx.q<CallQueue>(
    `with q as materialized (
       select lead_id, full_name, due_at, bucket, date_trunc('milliseconds', due_at) as at
       from public.v_tasks where ${CALLS} and lead_id is not null
     ), mine as (
       select min(at) as at from q where lead_id = $1::uuid
     ), place as (
       select coalesce($2::timestamptz, mine.at, '-infinity') as at from mine
     ), others as (
       select q.*, (q.at, q.lead_id) > (place.at, $1::uuid) as is_after from q, place where q.lead_id <> $1::uuid
     )
     select
       (select jsonb_build_object('lead_id', lead_id, 'full_name', full_name, 'due_at', at)
          from others where not is_after order by at desc, lead_id desc limit 1) as prev,
       (select jsonb_build_object('lead_id', lead_id, 'full_name', full_name, 'due_at', at)
          from others where is_after order by at, lead_id limit 1) as next,
       (select count(*)::int from others where bucket in ('overdue', 'today')) as left,
       coalesce($2::timestamptz is distinct from mine.at and $2::timestamptz is not null, false) as done
     from mine`,
    [lead, cursor],
  );
  const step = (s: QueueStep | null) => s && { ...s, due_at: new Date(s.due_at) };
  return { prev: step(row!.prev), next: step(row!.next), left: row!.left, done: row!.done };
}
