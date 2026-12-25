import { beforeAll, describe, expect, it } from 'vitest';
import type { Driver, Tx } from '@/lib/db/driver';
import { DEMO_ROOM, DEMO_SOURCES, DEMO_USERS as U, topUpDemo } from '@/lib/db/seed-demo';
import { asOwner, asUser, freshDb } from './helpers';

let db: Driver;
beforeAll(async () => {
  db = await freshDb();
});

type J = Record<string, unknown>;
const one = async <T = J>(tx: Tx, sql: string, params?: unknown[]) => (await tx.q<{ r: T }>(sql, params))[0]!.r;
const newLead = (tx: Tx, phone = '+998901234567', extra: J = {}) =>
  one<{ id: string; duplicate: boolean; repeat: boolean }>(tx, 'select public.create_lead($1) as r', [
    { full_name: 'Test Mijoz', phone, ...extra },
  ]);
const stage = (tx: Tx, id: string, s: string, p: J = {}) =>
  one<J>(tx, 'select public.change_stage($1, $2, $3) as r', [id, s, p]);
const openTasks = async (tx: Tx, lead: string) =>
  tx.q<{ kind: string; due_at: Date }>(
    'select kind, due_at from public.tasks where lead_id = $1 and done_at is null and canceled_at is null',
    [lead],
  );
const inHour = () => new Date(Date.now() + 3600_000).toISOString();
/** Another task of an open lead of the operator (demo data). */
const clientTask = (tx: Tx) =>
  one<string>(
    tx,
    `insert into public.tasks (lead_id, kind, title, due_at)
     select id, 'other', 'Hujjat yuborish', now() from public.leads
     where owner_id = $1 and stage = 'callback' order by id limit 1 returning id as r`,
    [U.operator],
  );
const actAs = (tx: Tx, uid: string) =>
  tx.q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid })]);
const OTHER_ROOM = '00000000-0000-4000-8000-0000000000c3';
const OTHER_ROP = '00000000-0000-4000-8000-0000000000c4';
const order = { order: { total: 950000, address: 'Toshkent', items: [{ product_id: '', qty: 4 }] } };
async function withProduct(tx: Tx) {
  const [p] = await tx.q<{ id: string }>('select id from public.products order by sort limit 1');
  return { order: { ...order.order, items: [{ product_id: p!.id, qty: 4 }] } };
}

describe('migrations and demo seed', () => {
  it('produce demo leads in every stage, each open lead with exactly one open call task', async () => {
    const rows = await asOwner(db, (tx) =>
      tx.q<{ stage: string; n: number }>('select stage::text, count(*)::int as n from public.leads group by 1'),
    );
    expect(rows.map((r) => r.stage).sort()).toEqual(
      ['confirmed', 'invalid', 'new', 'no_answer', 'refused', 'consulting', 'callback', 'almost'].sort(),
    );
    const bad = await asOwner(db, (tx) =>
      tx.q(`select l.id from public.leads l where l.stage in ('new','no_answer','consulting','callback','almost')
            and (select count(*) from public.tasks t where t.lead_id = l.id and t.kind <> 'other' and t.done_at is null and t.canceled_at is null) <> 1`),
    );
    expect(bad).toHaveLength(0);
  });
});

describe('lead intake', () => {
  it('creates customer, lead in "Yangi" and a call task due now', async () => {
    await asUser(db, U.operator, async (tx) => {
      const r = await newLead(tx);
      expect(r.duplicate).toBe(false);
      const [l] = await tx.q<J>('select stage, owner_id, phone_masked from public.v_leads where id = $1', [r.id]);
      expect(l).toMatchObject({ stage: 'new', owner_id: U.operator, phone_masked: '+998 90 *** 45 67' });
      const t = await openTasks(tx, r.id);
      expect(t).toHaveLength(1);
      expect(t[0]!.kind).toBe('call');
    });
  });

  it('joins a repeat application to the open lead (no duplicate)', async () => {
    await asUser(db, U.operator, async (tx) => {
      const a = await newLead(tx, '90 777 11 22');
      const b = await newLead(tx, '+998 (90) 777-11-22', { note: 'yana yozdi' });
      expect(b).toMatchObject({ id: a.id, duplicate: true });
      const [n] = await tx.q<{ n: number }>(
        `select count(*)::int as n from public.lead_events where lead_id = $1 and kind = 'repeat'`,
        [a.id],
      );
      expect(n!.n).toBe(1);
    });
  });

  it('marks a returning customer after the old lead is closed', async () => {
    await asUser(db, U.operator, async (tx) => {
      const a = await newLead(tx, '901112233');
      await stage(tx, a.id, 'refused', { reason: 'expensive' });
      const b = await newLead(tx, '901112233');
      expect(b.duplicate).toBe(false);
      expect(b.repeat).toBe(true);
    });
  });

  it('rejects a wrong phone and a missing name', async () => {
    await asUser(db, U.operator, async (tx) => {
      await expect(newLead(tx, '12345')).rejects.toThrow(/BAD_PHONE/);
    });
    await asUser(db, U.operator, async (tx) => {
      await expect(one(tx, 'select public.create_lead($1) as r', [{ phone: '901234567' }])).rejects.toThrow(
        /NAME_REQUIRED/,
      );
    });
  });

  it('webhook intake works for the service connection only', async () => {
    await asOwner(db, async (tx) => {
      const r = await one<J>(tx, 'select public.ingest_lead($1, $2) as r', [
        'demo-website',
        { full_name: 'Sayt', phone: '933334455', product: 'kids' },
      ]);
      const [l] = await tx.q<J>(
        'select l.owner_id, p.name from public.leads l join public.products p on p.id = l.product_id where l.id = $1',
        [r.id],
      );
      expect(l).toMatchObject({ owner_id: null, name: 'AJR Sedana Kids' });
    });
    await asUser(db, U.operator, async (tx) => {
      await expect(tx.q('select public.ingest_lead($1, $2)', ['demo-website', {}])).rejects.toThrow(
        /permission denied/,
      );
    });
  });
});

describe('stage machine', () => {
  it('"Ko‘tarmadi": +1h, +3h, then tomorrow 10:00; suggests closing after 5 attempts', async () => {
    await asUser(db, U.operator, async (tx) => {
      const { id } = await newLead(tx);
      const r1 = await stage(tx, id, 'no_answer');
      expect(new Date(r1.due_at as string).getTime() - Date.now()).toBeGreaterThan(55 * 60_000);
      expect(new Date(r1.due_at as string).getTime() - Date.now()).toBeLessThan(65 * 60_000);
      const r2 = await stage(tx, id, 'no_answer');
      expect(Math.round((new Date(r2.due_at as string).getTime() - Date.now()) / 60_000)).toBeGreaterThanOrEqual(179);
      const r3 = await stage(tx, id, 'no_answer');
      const [loc] = await tx.q<{ h: number; d: number }>(
        `select extract(hour from ($1::timestamptz at time zone 'Asia/Tashkent'))::int as h,
                (($1::timestamptz at time zone 'Asia/Tashkent')::date - (now() at time zone 'Asia/Tashkent')::date) as d`,
        [r3.due_at],
      );
      expect(loc).toEqual({ h: 10, d: 1 });
      await stage(tx, id, 'no_answer');
      const r5 = await stage(tx, id, 'no_answer');
      expect(r5).toMatchObject({ attempts: 5, suggest_close: true });
      expect(await openTasks(tx, id)).toHaveLength(1);
    });
  });

  it('Maslahatlashadi / Qayta aloqa / Most zakaz need the next contact time and create a callback', async () => {
    for (const st of ['consulting', 'callback', 'almost']) {
      await asUser(db, U.operator, async (tx) => {
        const { id } = await newLead(tx);
        await expect(stage(tx, id, st, {})).rejects.toThrow(/DUE_REQUIRED/);
      });
    }
    await asUser(db, U.operator, async (tx) => {
      const { id } = await newLead(tx);
      await expect(
        stage(tx, id, 'callback', { due_at: new Date(Date.now() - 3600_000).toISOString() }),
      ).rejects.toThrow(/DUE_PAST/);
    });
    await asUser(db, U.operator, async (tx) => {
      const { id } = await newLead(tx);
      await stage(tx, id, 'almost', {
        note: 'Pensiyadan keyin oladi',
        due_at: new Date(Date.now() + 5 * 86400_000).toISOString(),
      });
      const t = await openTasks(tx, id);
      expect(t.map((x) => x.kind)).toEqual(['callback']);
      const [l] = await tx.q<J>(
        'select stage, first_call_at is not null as called, contacted_at is not null as contacted, is_open from public.v_leads where id = $1',
        [id],
      );
      expect(l).toEqual({ stage: 'almost', called: true, contacted: true, is_open: true });
      // "Most zakaz" is still an open lead: a repeat application joins it.
      expect((await newLead(tx)).duplicate).toBe(true);
    });
  });

  it('"Rad etdi" needs a reason, and a note for "Boshqa"; closing cancels open tasks', async () => {
    await asUser(db, U.operator, async (tx) => {
      const { id } = await newLead(tx);
      await expect(stage(tx, id, 'refused', {})).rejects.toThrow(/REASON_REQUIRED/);
    });
    await asUser(db, U.operator, async (tx) => {
      const { id } = await newLead(tx);
      await expect(stage(tx, id, 'refused', { reason: 'other' })).rejects.toThrow(/NOTE_REQUIRED/);
    });
    await asUser(db, U.operator, async (tx) => {
      const { id } = await newLead(tx);
      await one(tx, 'select public.create_task($1) as r', [{ lead_id: id, title: 'Eslatma', due_at: inHour() }]);
      await stage(tx, id, 'refused', { reason: 'other', note: 'Eri ruxsat bermadi' });
      expect(await openTasks(tx, id)).toHaveLength(0);
      const [l] = await tx.q<J>(
        'select lost_reason, lost_note, closed_at is not null as closed from public.leads where id = $1',
        [id],
      );
      expect(l).toEqual({ lost_reason: 'other', lost_note: 'Eri ruxsat bermadi', closed: true });
    });
  });

  it('"Buyurtma tasdiqlandi" needs a sum and products, creates the order', async () => {
    await asUser(db, U.operator, async (tx) => {
      const { id } = await newLead(tx);
      await expect(stage(tx, id, 'confirmed', { order: { items: [] } })).rejects.toThrow(/TOTAL_REQUIRED/);
    });
    await asUser(db, U.operator, async (tx) => {
      const { id } = await newLead(tx);
      await expect(stage(tx, id, 'confirmed', { order: { total: 400000, items: [] } })).rejects.toThrow(
        /ITEMS_REQUIRED/,
      );
    });
    await asUser(db, U.operator, async (tx) => {
      const { id } = await newLead(tx);
      await stage(tx, id, 'confirmed', await withProduct(tx));
      // B1.4: it waits for the ROP, and only then stands among the confirmed orders.
      expect(await tx.q('select 1 from public.v_orders where lead_id = $1', [id])).toEqual([]);
      const [o] = await tx.q<J>(
        `select total, items -> 0 -> 'qty' as qty, full_name, step from public.v_order_desk where lead_id = $1`,
        [id],
      );
      expect(o).toEqual({ total: 950000, qty: 4, full_name: 'Test Mijoz', step: 'waiting' });
      expect(await openTasks(tx, id)).toHaveLength(0);
      await expect(stage(tx, id, 'consulting', { due_at: inHour() })).rejects.toThrow(/FORBIDDEN/);
    });
  });

  it('only admin can undo a confirmed order; the order is canceled', async () => {
    let id = '';
    await asOwner(db, async (tx) => {
      await tx.q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: U.operator })]);
      id = (await newLead(tx, '+998977776655')).id;
      await stage(tx, id, 'confirmed', await withProduct(tx));
      await tx.q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: U.admin })]);
      await stage(tx, id, 'callback', { due_at: inHour() });
      const [o] = await tx.q<J>('select status from public.orders where lead_id = $1', [id]);
      expect(o!.status).toBe('canceled');
      const [l] = await tx.q<J>('select stage, confirmed_at from public.leads where id = $1', [id]);
      expect(l).toEqual({ stage: 'callback', confirmed_at: null });
    });
  });

  it('never goes back to "Yangi"', async () => {
    await asUser(db, U.operator, async (tx) => {
      const { id } = await newLead(tx);
      await stage(tx, id, 'no_answer');
      await expect(stage(tx, id, 'new')).rejects.toThrow(/BAD_STAGE/);
    });
  });
});

describe('tasks', () => {
  it('a call task of an open lead is closed only by recording the result', async () => {
    await asUser(db, U.operator, async (tx) => {
      const { id } = await newLead(tx);
      const [t] = await tx.q<{ id: string }>('select id from public.tasks where lead_id = $1', [id]);
      await expect(tx.q('select public.complete_task($1)', [t!.id])).rejects.toThrow(/NEED_RESULT/);
    });
  });

  it('own tasks can be completed and rescheduled (not into the past); buckets are computed', async () => {
    await asUser(db, U.operator, async (tx) => {
      const tid = await one<string>(tx, 'select public.create_task($1) as r', [{ title: 'Reja', due_at: inHour() }]);
      await expect(
        tx.q('select public.reschedule_task($1, $2)', [tid, new Date(Date.now() - 7200_000)]),
      ).rejects.toThrow(/DUE_PAST/);
    });
    await asUser(db, U.operator, async (tx) => {
      const tid = await one<string>(tx, 'select public.create_task($1) as r', [
        { title: 'Qo‘ng‘iroq rejasini tuzish', due_at: inHour() },
      ]);
      const [b] = await tx.q<{ bucket: string }>('select bucket from public.v_tasks where id = $1', [tid]);
      expect(['today', 'later']).toContain(b!.bucket);
      await tx.q('select public.reschedule_task($1, $2)', [tid, new Date(Date.now() + 3 * 86400_000)]);
      const [v] = await tx.q<{ bucket: string }>('select bucket from public.v_tasks where id = $1', [tid]);
      expect(v!.bucket).toBe('later');
      await tx.q('select public.complete_task($1)', [tid]);
      expect(await tx.q('select 1 from public.v_tasks where id = $1', [tid])).toHaveLength(0);
    });
  });

  it('a task of a client is moved and closed only by those who see the client', async () => {
    for (const [uid, sees] of [
      [U.operator, true],
      [U.rop, true],
      [U.admin, true],
      [U.operator2, false],
      [OTHER_ROP, false],
    ] as const)
      for (const sql of ['select public.reschedule_task($1, $2)', 'select public.complete_task($1)'])
        await asOwner(db, async (tx) => {
          await tx.exec(`insert into public.rooms (id, name) values ('${OTHER_ROOM}', '2-xona');
            insert into public.users (id, login, full_name, role, room_id)
              values ('${OTHER_ROP}', 'other.rop', 'Boshqa Rop', 'rop', '${OTHER_ROOM}')`);
          const tid = await clientTask(tx);
          await actAs(tx, uid);
          await tx.q('set local role authenticated');
          const act = tx.q(sql, sql.includes('$2') ? [tid, inHour()] : [tid]);
          if (sees) await act;
          else await expect(act).rejects.toThrow('NOT_FOUND: Vazifa topilmadi');
        });
  });
});

// Two people who work with one client at the same moment must wait for each other, not deadlock: everybody takes the
// lead first, then its task. PGlite has one connection, so the race itself runs in scripts/race-task-locks.mjs.
describe('lock order: the lead, then its task', () => {
  it('a task is taken together with its lead', async () => {
    await asOwner(db, async (tx) => {
      // A task from the demo data: writing a new one here would lock its lead already.
      const tid = await one<string>(
        tx,
        `select t.id as r from public.tasks t join public.leads l on l.id = t.lead_id
         where l.owner_id = $1 and t.done_at is null and t.canceled_at is null order by t.id limit 1`,
        [U.operator],
      );
      await actAs(tx, U.operator);
      const locked = () =>
        one<boolean>(
          tx,
          `select l.xmax::text = pg_current_xact_id()::text as r
             from public.leads l join public.tasks t on t.lead_id = l.id where t.id = $1`,
          [tid],
        );
      expect(await locked()).toBe(false);
      await tx.q('select app_private.task_for_change($1)', [tid]);
      expect(await locked()).toBe(true);
    });
  });

  it('every function that writes tasks takes the lead before them', async () => {
    const LEAD =
      /app_private\.(lead|task)_for_change\(|update public\.leads|from public\.leads[^;]*for (no key update|update|key share)/;
    const TASK = /app_private\.task_for_change\(|update public\.tasks|from public\.tasks[^;]*for (no key )?update/;
    const rows = await asOwner(db, (tx) =>
      tx.q<{ name: string; body: string }>(
        `select p.proname as name, p.prosrc as body from pg_proc p
         where p.pronamespace in ('public'::regnamespace, 'app_private'::regnamespace)`,
      ),
    );
    const writers = rows.filter((f) => TASK.test(f.body));
    expect(writers.map((f) => f.name)).toEqual(
      expect.arrayContaining(['task_for_change', 'reschedule_task', 'complete_task', 'close_task', 'change_stage']),
    );
    const wrong = writers.filter((f) => {
      const lead = f.body.search(LEAD);
      return lead < 0 || lead > f.body.search(TASK);
    });
    // ingest() holds the open lead when it calls call_today().
    expect(wrong.map((f) => f.name)).toEqual(['call_today']);
    // The full lock of the lead comes first: raising a shared one later is a deadlock of its own.
    for (const name of ['change_stage', 'close_task']) {
      const { body } = writers.find((f) => f.name === name)!;
      expect(body.slice(0, body.search(TASK)), name).toContain('lead_for_change(');
    }
  });
});

describe('lead card v2.1', () => {
  it('shows the full phone and who owns the lead since when; copying is logged', async () => {
    await asUser(db, U.operator, async (tx) => {
      const { id } = await newLead(tx, '+998935550011');
      const [l] = await tx.q<J>(
        'select phone_e164, owner_name, assigned_at is not null as assigned from public.v_leads where id = $1',
        [id],
      );
      expect(l).toEqual({ phone_e164: '+998935550011', owner_name: 'Dilnoza Karimova', assigned: true });
      await tx.q('select public.log_phone_copy($1)', [id]);
      const [e] = await tx.q<J>(`select data from public.lead_events where lead_id = $1 and kind = 'phone_viewed'`, [
        id,
      ]);
      expect(e!.data).toEqual({ copy: true });
    });
  });

  it('saves the BAD questionnaire', async () => {
    await asUser(db, U.operator, async (tx) => {
      const { id } = await newLead(tx);
      await tx.q('select public.save_customer_profile($1, $2)', [
        id,
        { for_whom: 'O‘zi', age: '46', gender: 'ayol', problem: 'Bo‘g‘im og‘rig‘i' },
      ]);
      const [p] = await tx.q<J>(
        'select for_whom, age, gender, problem, allergy from public.customer_profile cp join public.leads l on l.customer_id = cp.customer_id where l.id = $1',
        [id],
      );
      expect(p).toEqual({ for_whom: 'O‘zi', age: 46, gender: 'ayol', problem: 'Bo‘g‘im og‘rig‘i', allergy: null });
    });
  });

  it('pins one note per lead', async () => {
    await asUser(db, U.operator, async (tx) => {
      const { id } = await newLead(tx);
      await tx.q('select public.add_note($1, $2)', [id, 'Birinchi']);
      await tx.q('select public.add_note($1, $2)', [id, 'Muhim izoh']);
      const notes = await tx.q<{ id: number; note: string }>(
        `select id, note from public.lead_events where lead_id = $1 and kind = 'note' order by id`,
        [id],
      );
      await tx.q('select public.pin_note($1, true)', [notes[0]!.id]);
      await tx.q('select public.pin_note($1, true)', [notes[1]!.id]);
      const pinned = await tx.q<J>(
        'select note from public.v_lead_events where lead_id = $1 and pinned_at is not null',
        [id],
      );
      expect(pinned).toEqual([{ note: 'Muhim izoh' }]);
      await tx.q('select public.pin_note($1, false)', [notes[1]!.id]);
      expect(
        await tx.q('select 1 from public.lead_events where lead_id = $1 and pinned_at is not null', [id]),
      ).toHaveLength(0);
    });
  });
});

describe('rooms, ROP and plans (D2)', () => {
  const count = (tx: Tx, where: string, p: unknown[] = []) =>
    tx.q<{ n: number }>(`select count(*)::int as n from public.v_leads ${where}`, p).then((r) => r[0]!.n);

  it('operator sees only own leads, ROP the whole room including unassigned, admin everything', async () => {
    const all = await asOwner(db, (tx) => count(tx, ''));
    const unassigned = await asOwner(db, (tx) => count(tx, 'where owner_id is null'));
    expect(unassigned).toBeGreaterThan(0);
    await asUser(db, U.operator, async (tx) => {
      expect(await count(tx, 'where owner_id is distinct from $1', [U.operator])).toBe(0);
    });
    await asUser(db, U.rop, async (tx) => {
      expect(await count(tx, '')).toBe(all);
      expect(await count(tx, 'where owner_id is null')).toBe(unassigned);
    });
    await asUser(db, U.admin, async (tx) => expect(await count(tx, '')).toBe(all));
  });

  it('ROP assigns leads to an operator; open tasks follow; operators cannot assign', async () => {
    await asUser(db, U.rop, async (tx) => {
      const ids = (await tx.q<{ id: string }>('select id from public.leads where owner_id is null')).map((r) => r.id);
      const [r] = await tx.q<{ n: number }>('select public.assign_leads($1::uuid[], $2) as n', [ids, U.operator2]);
      expect(r!.n).toBe(ids.length);
      const [t] = await tx.q<{ n: number }>(
        `select count(*)::int as n from public.tasks where lead_id = any($1::uuid[]) and done_at is null and assignee_id = $2`,
        [ids, U.operator2],
      );
      expect(t!.n).toBe(ids.length);
      const [e] = await tx.q<{ n: number }>(
        `select count(*)::int as n from public.lead_events where kind = 'assigned' and lead_id = any($1::uuid[])`,
        [ids],
      );
      expect(e!.n).toBe(ids.length);
    });
    await asUser(db, U.operator, async (tx) => {
      const [l] = await tx.q<{ id: string }>('select id from public.leads limit 1');
      await expect(tx.q('select public.assign_leads($1::uuid[], $2)', [[l!.id], U.operator])).rejects.toThrow(
        /FORBIDDEN/,
      );
    });
  });

  it('webhook lead: room of the source; unassigned while the room has two operators, auto-assigned with one', async () => {
    await asOwner(db, async (tx) => {
      const r = await one<J>(tx, 'select public.ingest_lead($1, $2) as r', [
        'demo-website',
        { full_name: 'Ikki', phone: '933330001' },
      ]);
      const [l] = await tx.q<J>('select owner_id, room_id from public.leads where id = $1', [r.id]);
      expect(l).toEqual({ owner_id: null, room_id: DEMO_ROOM });
      await tx.q(`update public.users set is_active = false where id = $1`, [U.operator2]);
      const r2 = await one<J>(tx, 'select public.ingest_lead($1, $2) as r', [
        'demo-website',
        { full_name: 'Bir', phone: '933330002' },
      ]);
      const [l2] = await tx.q<J>('select owner_id from public.leads where id = $1', [r2.id]);
      expect(l2!.owner_id).toBe(U.operator);
    });
  });

  it('plan: today needed = what is left this morning ÷ working days left (Sunday off by default)', async () => {
    await asOwner(db, async (tx) => {
      // Monday 2026-12-14: Mon–Sat from 14 to 31 December = 16 working days.
      const [w] = await tx.q<{ n: number }>(`select public.workdays_left($1, '2026-12-14') as n`, [DEMO_ROOM]);
      expect(w!.n).toBe(16);
      await tx.q(`update public.rooms set workdays = '{1,2,3,4,5,6,7}' where id = $1`, [DEMO_ROOM]);
      const [w7] = await tx.q<{ n: number }>(`select public.workdays_left($1, '2026-12-14') as n`, [DEMO_ROOM]);
      expect(w7!.n).toBe(18);
    });
    await asUser(db, U.rop, async (tx) => {
      await tx.q(`select public.set_plan($1, (now() at time zone 'Asia/Tashkent')::date, 30000000)`, [U.operator]);
      const p = await one<{
        plan: number;
        sold: number;
        sold_today: number;
        days_left: number;
        today_needed: number;
        remaining: number;
      }>(tx, 'select public.plan_status($1) as r', [U.operator]);
      expect(p.plan).toBe(30000000);
      expect(p.remaining).toBe(Math.max(30000000 - p.sold, 0));
      const need = p.days_left > 0 ? Math.max(30000000 - (p.sold - p.sold_today), 0) / p.days_left : p.remaining;
      expect(p.today_needed).toBe(Math.ceil(need / 1000) * 1000); // U23: whole 1 000 so'm
    });
    await asUser(db, U.operator, async (tx) => {
      await expect(tx.q(`select public.set_plan($1, current_date, 1)`, [U.operator])).rejects.toThrow(/FORBIDDEN/);
    });
    await asUser(db, U.operator, async (tx) => {
      const p = await one<{ plan: number }>(tx, 'select public.plan_status() as r');
      expect(p.plan).toBe(30000000); // seeded plan, visible to the operator
    });
  });
});

describe('privacy and access', () => {
  it('customers of other operators stay hidden; get_full_phone writes history', async () => {
    await asUser(db, U.operator, async (tx) => {
      // v2.1: the number is visible to whoever sees the lead (decision 2026-11-30), but not other columns' secrets.
      await expect(tx.q('select secret_hash from public.sources limit 1')).rejects.toThrow(/permission denied/);
    });
    await asUser(db, U.operator, async (tx) => {
      const { id } = await newLead(tx, '+998935556677');
      expect(await one(tx, 'select public.get_full_phone($1) as r', [id])).toBe('+998935556677');
      const [e] = await tx.q<{ n: number }>(
        `select count(*)::int as n from public.lead_events where lead_id = $1 and kind = 'phone_viewed'`,
        [id],
      );
      expect(e!.n).toBe(1);
      expect(await tx.q('select * from public.find_leads_by_phone($1)', ['93 555 66 77'])).toHaveLength(1);
    });
  });

  it('screens cannot write tables directly', async () => {
    await asUser(db, U.operator, async (tx) => {
      await expect(tx.q(`update public.leads set stage = 'confirmed'`)).rejects.toThrow(/permission denied/);
    });
    await asUser(db, U.operator, async (tx) => {
      await expect(tx.q(`select secret_hash from public.sources`)).rejects.toThrow(/permission denied/);
    });
  });

  it('another operator does not see leads owned by someone else; inactive users are refused', async () => {
    const other = '00000000-0000-4000-8000-000000000099';
    await asOwner(db, async (tx) => {
      await tx.q(
        `insert into public.users (id, login, full_name, role) values ($1, 'op2', 'Ikkinchi Operator', 'operator')`,
        [other],
      );
      await tx.q(`set local role authenticated`);
      await tx.q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: other })]);
      const [n] = await tx.q<{ n: number }>(`select count(*)::int as n from public.v_leads where owner_id = $1`, [
        U.operator,
      ]);
      expect(n!.n).toBe(0);
      // v2.2: unassigned leads wait for the ROP (manual distribution) — an operator does not see them.
      const [m] = await tx.q<{ n: number }>(`select count(*)::int as n from public.v_leads where owner_id is null`);
      expect(m!.n).toBe(0);
      await tx.q('reset role');
      await tx.q(`update public.users set is_active = false where id = $1`, [other]);
      await tx.q(`set local role authenticated`);
      await expect(tx.q('select public.create_lead($1)', [{ full_name: 'X', phone: '901234500' }])).rejects.toThrow(
        /AUTH/,
      );
    });
  });

  it('admin functions are refused for an operator', async () => {
    await asUser(db, U.operator, async (tx) => {
      await expect(tx.q('select public.admin_save_product($1)', [{ name: 'X' }])).rejects.toThrow(/FORBIDDEN/);
    });
  });
});

describe('numbers', () => {
  it('operator pay: 10 % + 1 mln for every full 40 mln', async () => {
    await asUser(db, U.operator, async (tx) => {
      expect(await one(tx, 'select public.pay_calc(95000000) as r')).toMatchObject({
        commission: 9500000,
        bonus: 2000000,
        total: 11500000,
        to_next_bonus: 25000000,
      });
      expect(await one(tx, 'select public.pay_calc(0) as r')).toMatchObject({ total: 0, to_next_bonus: 40000000 });
    });
  });

  it('dashboard matches the orders view; analytics funnel narrows step by step', async () => {
    await asUser(db, U.admin, async (tx) => {
      const d = await one<J>(tx, 'select public.dashboard() as r');
      const [s] = await tx.q<{ n: number; s: number }>(
        `select count(*)::int as n, coalesce(sum(total), 0)::bigint as s from public.v_orders
         where confirmed_at >= (date_trunc('month', now() at time zone 'Asia/Tashkent') at time zone 'Asia/Tashkent')`,
      );
      expect(d.confirmed_count).toBe(s!.n);
      expect(d.confirmed_sum).toBe(s!.s);
      expect((d.pay as J).sales).toBe(s!.s);
      const a = await one<{ funnel: Record<string, number>; by_source: unknown[] }>(
        tx,
        `select public.analytics(((now() at time zone 'Asia/Tashkent')::date - 60), (now() at time zone 'Asia/Tashkent')::date) as r`,
      );
      const f = a.funnel;
      expect(f.leads).toBeGreaterThan(100);
      expect(f.leads! >= f.called! && f.called! >= f.contacted! && f.contacted! >= f.confirmed!).toBe(true);
      expect(a.by_source.length).toBeGreaterThan(2);
    });
  });

  it('analytics filters by source', async () => {
    await asUser(db, U.admin, async (tx) => {
      const a = await one<{ funnel: { leads: number } }>(
        tx,
        `select public.analytics(((now() at time zone 'Asia/Tashkent')::date - 60), (now() at time zone 'Asia/Tashkent')::date, $1) as r`,
        [DEMO_SOURCES.telegram],
      );
      const [n] = await tx.q<{ n: number }>(`select count(*)::int as n from public.leads where source_id = $1`, [
        DEMO_SOURCES.telegram,
      ]);
      expect(a.funnel.leads).toBe(n!.n);
    });
  });
});

describe('rating (D8)', () => {
  type Row = {
    place: number;
    user_id: string;
    full_name: string;
    orders: number;
    total: number;
    plan: number | null;
    progress: number | null;
    is_me: boolean;
  };
  const rating = (tx: Tx, period: string, day: string | null = null) =>
    tx.q<Row>('select * from public.rating($1, $2::date)', [period, day]);
  const DAY = '2020-01-15';
  /** Owner-side setup: move existing orders onto a quiet day with known operators and sums. */
  async function placeOrders(tx: Tx, spec: [string, number][]) {
    await tx.q('reset role');
    const ids = await tx.q<{ id: string }>(
      `select id from public.orders where status = 'confirmed' order by id limit $1`,
      [spec.length],
    );
    for (const [i, [uid, total]] of spec.entries())
      await tx.q(
        `update public.orders set created_by = $2, total = $3, confirmed_at = ($4::timestamp + interval '11 hours') at time zone 'Asia/Tashkent' where id = $1`,
        [ids[i]!.id, uid, total, DAY],
      );
  }

  it('ranks the room’s operators by order count, then by sum; no pay in the result', async () => {
    await asUser(db, U.operator, async (tx) => {
      await placeOrders(tx, [
        [U.operator, 400000],
        [U.operator, 400000],
        [U.operator2, 950000],
        [U.operator2, 400000],
      ]);
      for (const [uid, amount] of [
        [U.operator, 2600000],
        [U.operator2, 13500000],
      ] as const)
        await tx.q(
          `insert into public.plans (user_id, month, amount) values ($1, '2020-01-01', $2)
           on conflict (user_id, month) do update set amount = excluded.amount`,
          [uid, amount],
        );
      await tx.q('set local role authenticated');

      const day = await rating(tx, 'day', DAY);
      expect(day.map((r) => [r.place, r.user_id, r.orders, r.total])).toEqual([
        [1, U.operator2, 2, 1350000],
        [2, U.operator, 2, 800000],
      ]);
      expect(day.find((r) => r.user_id === U.operator)!.is_me).toBe(true);
      expect(day[0]!.plan).toBeNull(); // plan % only for the month
      expect(Object.keys(day[0]!)).not.toContain('pay');

      const month = await rating(tx, 'month', DAY);
      const mine = month.find((r) => r.user_id === U.operator)!;
      expect(mine).toMatchObject({ orders: 2, total: 800000, plan: 2600000, progress: 31 });
      // A colleague's plan amount stays hidden from an operator (plans RLS); only the % is shown.
      expect(month.find((r) => r.user_id === U.operator2)).toMatchObject({ plan: null, progress: 10 });
      // ROP and admin are not ranked.
      expect(month.map((r) => r.user_id).sort()).toEqual([U.operator, U.operator2].sort());
    });
  });

  it('more orders beat a bigger sum; today’s rating matches the orders table', async () => {
    await asUser(db, U.operator, async (tx) => {
      await placeOrders(tx, [
        [U.operator, 400000],
        [U.operator, 400000],
        [U.operator, 400000],
        [U.operator2, 5000000],
        [U.operator2, 5000000],
      ]);
      await tx.q('set local role authenticated');
      expect((await rating(tx, 'day', DAY)).map((r) => [r.place, r.user_id])).toEqual([
        [1, U.operator],
        [2, U.operator2],
      ]);

      const today = await rating(tx, 'day');
      await tx.q('reset role');
      const counts = await tx.q<{ created_by: string; n: number; s: number }>(
        `select created_by, count(*)::int as n, sum(total)::bigint as s from public.orders
         where status = 'confirmed' and (confirmed_at at time zone 'Asia/Tashkent')::date = (now() at time zone 'Asia/Tashkent')::date
         group by created_by`,
      );
      for (const r of today) {
        const c = counts.find((x) => x.created_by === r.user_id);
        expect([r.orders, r.total]).toEqual([c?.n ?? 0, c?.s ?? 0]);
      }
    });
  });

  it('an operator sees only their own room; admin sees every operator; a bad period is refused', async () => {
    await asUser(db, U.operator, async (tx) => {
      await tx.q('reset role');
      const [room] = await tx.q<{ id: string }>(`insert into public.rooms (name) values ('Test xona') returning id`);
      await tx.q('update public.users set room_id = $1 where id = $2', [room!.id, U.operator2]);
      await tx.q('set local role authenticated');
      expect((await rating(tx, 'month')).map((r) => r.user_id)).toEqual([U.operator]);
      await expect(rating(tx, 'year')).rejects.toThrow(/BAD_PERIOD/);
    });
    await asUser(db, U.admin, async (tx) => {
      const ids = (await rating(tx, 'month')).map((r) => r.user_id);
      expect(ids).toEqual(expect.arrayContaining([U.operator, U.operator2]));
      expect(ids).not.toContain(U.rop);
    });
  });

  it('"Keyingi lid" is gone', async () => {
    await asUser(db, U.operator, async (tx) => {
      await expect(tx.q('select public.next_lead(null)')).rejects.toThrow(/does not exist/);
    });
  });
});

describe('bulk close (D4)', () => {
  it('closes several own leads as Atkaz with one reason; all or nothing', async () => {
    await asUser(db, U.operator, async (tx) => {
      const ids = (
        await tx.q<{ id: string }>(
          `select id from public.leads where owner_id = $1 and stage = 'no_answer' order by created_at limit 2`,
          [U.operator],
        )
      ).map((r) => r.id);
      expect(ids).toHaveLength(2);
      const n = await one<number>(tx, `select public.close_leads($1::uuid[], 'refused', 'expensive', null) as r`, [
        ids,
      ]);
      expect(n).toBe(2);
      const rows = await tx.q<{ stage: string; lost_reason: string }>(
        'select stage::text, lost_reason::text from public.leads where id = any($1::uuid[])',
        [ids],
      );
      expect(rows.every((r) => r.stage === 'refused' && r.lost_reason === 'expensive')).toBe(true);
      expect(await openTasks(tx, ids[0]!)).toHaveLength(0);
    });
  });

  it('refuses open stages and someone else’s lead', async () => {
    await asUser(db, U.operator, async (tx) => {
      const [own] = await tx.q<{ id: string }>(
        `select id from public.leads where owner_id = $1 and stage = 'no_answer' limit 1`,
        [U.operator],
      );
      await expect(
        tx.q(`select public.close_leads($1::uuid[], 'consulting', null, null)`, [[own!.id]]),
      ).rejects.toThrow(/BAD_STAGE/);
    });
    const [other] = await asOwner(db, (tx) =>
      tx.q<{ id: string }>(`select id from public.leads where owner_id = $1 and stage = 'no_answer' limit 1`, [
        U.operator2,
      ]),
    );
    await asUser(db, U.operator, async (tx) => {
      await expect(
        tx.q(`select public.close_leads($1::uuid[], 'invalid', 'wrong_number', null)`, [[other!.id]]),
      ).rejects.toThrow(/NOT_FOUND/);
    });
  });
});

describe('best call time (D5)', () => {
  it('counts calls, pick-ups and sales per weekday × hour from the stage history', async () => {
    await asUser(db, U.admin, async (tx) => {
      const r = await one<{ cells: { dow: number; hour: number; calls: number; picked: number; sold: number }[] }>(
        tx,
        // Local (Tashkent) days, as on the analytics screen.
        `select public.call_times((now() at time zone 'Asia/Tashkent')::date - 90, (now() at time zone 'Asia/Tashkent')::date) as r`,
      );
      expect(r.cells.length).toBeGreaterThan(0);
      for (const c of r.cells) {
        expect(c.dow).toBeGreaterThanOrEqual(1);
        expect(c.dow).toBeLessThanOrEqual(7);
        expect(c.hour).toBeGreaterThanOrEqual(0);
        expect(c.hour).toBeLessThanOrEqual(23);
        expect(c.picked).toBeLessThanOrEqual(c.calls);
        expect(c.sold).toBeLessThanOrEqual(c.picked);
      }
      const [e] = await tx.q<{ calls: number; sold: number }>(
        `select count(*)::int as calls, count(*) filter (where to_stage = 'confirmed')::int as sold from public.lead_events
         where kind in ('stage', 'order') and actor_id is not null and to_stage is distinct from 'new'
           and coalesce(data->>'reason', '') <> 'duplicate'
           and created_at >= (((now() at time zone 'Asia/Tashkent')::date - 90)::timestamp at time zone 'Asia/Tashkent')
           and created_at < (((now() at time zone 'Asia/Tashkent')::date + 1)::timestamp at time zone 'Asia/Tashkent')`,
      );
      const sum = (k: 'calls' | 'sold') => r.cells.reduce((s, c) => s + c[k], 0);
      expect(sum('calls')).toBe(e!.calls);
      expect(sum('sold')).toBe(e!.sold);
    });
  });

  it('operator gets only own leads’ calls', async () => {
    const total = async (uid: string) =>
      asUser(db, uid, (tx) =>
        one<{ cells: { calls: number }[] }>(
          tx,
          // Local (Tashkent) days, as on the analytics screen.
          `select public.call_times((now() at time zone 'Asia/Tashkent')::date - 90, (now() at time zone 'Asia/Tashkent')::date) as r`,
        ).then((r) => r.cells.reduce((s, c) => s + c.calls, 0)),
      );
    expect(await total(U.operator)).toBeLessThan(await total(U.admin));
  });
});

describe('Excel import / export (D6)', () => {
  const imp = (tx: Tx, rows: J[]) =>
    one<{ created: number; duplicates: number; errors: { row: number; error: string }[] }>(
      tx,
      'select public.import_leads($1) as r',
      [rows],
    );

  it('ROP imports rows: new leads in the room, open duplicates skipped, bad rows reported', async () => {
    await asUser(db, U.rop, async (tx) => {
      const [dup] = await tx.q<{ phone: string }>(
        `select c.phone_e164 as phone from public.leads l join public.customers c on c.id = l.customer_id where l.stage = 'new' limit 1`,
      );
      const r = await imp(tx, [
        {
          row: 2,
          full_name: 'Import Bir',
          phone: '90 111 22 33',
          product: 'Kids',
          region: 'Samarqand',
          date: '2026-11-20',
        },
        { row: 3, full_name: 'Import Ikki', phone: '+998901112244', stage: 'refused' },
        { row: 4, full_name: 'Import Uch', phone: '+998901112255', stage: 'callback' },
        { row: 5, full_name: 'Dubl', phone: dup!.phone },
        { row: 6, full_name: 'Yomon', phone: '123' },
        { row: 7, full_name: 'Zakaz', phone: '+998901112266', stage: 'confirmed' },
      ]);
      expect(r.created).toBe(3);
      expect(r.duplicates).toBe(1);
      expect(r.errors.map((e) => e.row)).toEqual([6, 7]);
      const rows = await tx.q<{
        full_name: string;
        stage: string;
        region: string | null;
        product_name: string | null;
        created: string;
        room_id: string;
        tasks: number;
      }>(
        `select full_name, stage::text, region, product_name, (created_at at time zone 'Asia/Tashkent')::date::text as created, room_id,
           (select count(*)::int from public.tasks t where t.lead_id = v.id and t.done_at is null and t.canceled_at is null) as tasks
         from public.v_leads v where full_name like 'Import %' order by full_name`,
      );
      expect(rows.map((x) => [x.full_name, x.stage, x.tasks])).toEqual([
        ['Import Bir', 'new', 1],
        ['Import Ikki', 'refused', 0],
        ['Import Uch', 'callback', 1],
      ]);
      expect(rows[0]).toMatchObject({
        region: 'Samarqand',
        product_name: 'AJR Sedana Kids',
        created: '2026-11-20',
        room_id: DEMO_ROOM,
      });
    });
  });

  it('operators cannot import; export is written to the log', async () => {
    await asUser(db, U.operator, async (tx) => {
      await expect(imp(tx, [{ row: 2, full_name: 'X', phone: '+998901112277' }])).rejects.toThrow(/FORBIDDEN/);
    });
    await asUser(db, U.operator, async (tx) => {
      await expect(tx.q(`select public.log_export('{}'::jsonb, 5)`)).rejects.toThrow(/FORBIDDEN/);
    });
    await asUser(db, U.rop, async (tx) => {
      await tx.q(`select public.log_export('{"etap":"new"}'::jsonb, 12)`);
      const [r] = await tx.q<{ rows: number; user_id: string }>(
        'select rows, user_id from public.export_log order by id desc limit 1',
      );
      expect(r).toEqual({ rows: 12, user_id: U.rop });
    });
  });
});

describe('telephony (D7)', () => {
  const logCall = (tx: Tx, p: J) => one<J>(tx, 'select public.log_call($1) as r', [p]);

  it('admin sets an operator’s extension; operators cannot', async () => {
    await asUser(db, U.operator, async (tx) => {
      await expect(tx.q(`select public.admin_set_extension($1, '101')`, [U.operator])).rejects.toThrow(/FORBIDDEN/);
    });
    await asUser(db, U.admin, async (tx) => {
      await tx.q(`select public.admin_set_extension($1, '101')`, [U.operator]);
      const [u] = await tx.q<{ sip_ext: string }>('select sip_ext from public.users where id = $1', [U.operator]);
      expect(u!.sip_ext).toBe('101');
      await expect(tx.q(`select public.admin_set_extension($1, 'abc')`, [U.operator2])).rejects.toThrow(/BAD_EXT/);
    });
  });

  it('unanswered outgoing call marks the own new lead Ko‘tarmadi once; answered call keeps the recording', async () => {
    await asOwner(db, async (tx) => {
      await tx.q(`update public.users set sip_ext = '101' where id = $1`, [U.operator]);
      const [l] = await tx.q<{ id: string; phone: string }>(
        `select l.id, c.phone_e164 as phone from public.leads l join public.customers c on c.id = l.customer_id
         where l.owner_id = $1 and l.stage = 'new' order by l.created_at limit 1`,
        [U.operator],
      );
      const r1 = await logCall(tx, {
        call_id: 'pbx-1',
        ext: '101',
        phone: l!.phone,
        direction: 'out',
        status: 'no_answer',
        duration: 0,
      });
      expect(r1).toMatchObject({ ok: true, lead_id: l!.id, auto_no_answer: true });
      const r2 = await logCall(tx, {
        call_id: 'pbx-1',
        ext: '101',
        phone: l!.phone,
        direction: 'out',
        status: 'no_answer',
      });
      expect(r2).toMatchObject({ ok: true, duplicate: true });
      const [after] = await tx.q<{ stage: string; attempts: number }>(
        'select stage::text, attempts from public.leads where id = $1',
        [l!.id],
      );
      expect(after).toEqual({ stage: 'no_answer', attempts: 1 });

      const r3 = await logCall(tx, {
        call_id: 'pbx-2',
        ext: '101',
        phone: l!.phone,
        direction: 'out',
        status: 'answered',
        duration: 185,
        recording_url: 'https://pbx.example.uz/rec/pbx-2.mp3',
      });
      expect(r3).toMatchObject({ ok: true, auto_no_answer: false });
      const [e] = await tx.q<{ data: J }>(
        `select data from public.lead_events where lead_id = $1 and kind = 'call' order by id desc limit 1`,
        [l!.id],
      );
      expect(e!.data).toMatchObject({
        status: 'answered',
        duration: 185,
        recording_url: 'https://pbx.example.uz/rec/pbx-2.mp3',
      });

      const r4 = await logCall(tx, {
        call_id: 'pbx-3',
        ext: '101',
        phone: l!.phone,
        status: 'answered',
        recording_url: 'javascript:alert(1)',
      });
      expect(r4).toMatchObject({ ok: true });
      const [c] = await tx.q<{ recording_url: string | null }>(
        `select recording_url from public.calls where call_id = 'pbx-3'`,
      );
      expect(c!.recording_url).toBeNull();

      const r5 = await logCall(tx, {
        call_id: 'pbx-4',
        ext: '999',
        phone: '+998935550000',
        direction: 'in',
        status: 'answered',
      });
      expect(r5).toMatchObject({ ok: true, lead_id: null });
    });
  });

  it('screens cannot log calls; operators see only calls of leads they may see', async () => {
    await asUser(db, U.operator, async (tx) => {
      await expect(tx.q(`select public.log_call('{}'::jsonb)`)).rejects.toThrow(/permission denied/);
    });
    await asOwner(db, async (tx) => {
      const [l] = await tx.q<{ phone: string }>(
        `select c.phone_e164 as phone from public.leads l join public.customers c on c.id = l.customer_id where l.owner_id = $1 and app_private.is_open(l.stage) limit 1`,
        [U.operator],
      );
      await logCall(tx, { call_id: 'pbx-vis', phone: l!.phone, status: 'answered' });
      const seen = async (uid: string) => {
        await tx.q(`select set_config('request.jwt.claims', $1, true), set_config('role', 'authenticated', true)`, [
          JSON.stringify({ sub: uid }),
        ]);
        const [r] = await tx.q<{ n: number }>(`select count(*)::int as n from public.calls where call_id = 'pbx-vis'`);
        await tx.q('reset role');
        return r!.n;
      };
      expect(await seen(U.operator2)).toBe(0);
      expect(await seen(U.operator)).toBe(1);
    });
  });
});

describe('demo top-up (older demo databases)', () => {
  it('adds the ROP and the second operator with plans and some leads; no-op when they exist', async () => {
    await asOwner(db, async (tx) => {
      expect(await topUpDemo(tx)).toBe(false);
      // An older demo: only admin + operator.
      await tx.q(`update public.leads set owner_id = $1 where owner_id = $2`, [U.operator, U.operator2]);
      await tx.q(`update public.tasks set assignee_id = $1 where assignee_id = $2`, [U.operator, U.operator2]);
      await tx.q(`delete from public.plans`);
      // Two people become one below: a note can call a person only once.
      await tx.q(`delete from public.note_mentions`);
      // Every other reference to the two users goes to admin.
      const refs = await tx.q<{ t: string; c: string }>(
        `select format('%I.%I', n.nspname, r.relname) as t, a.attname as c
         from pg_constraint k join pg_class r on r.oid = k.conrelid join pg_namespace n on n.oid = r.relnamespace
         join pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1]
         where k.contype = 'f' and k.confrelid = 'public.users'::regclass and r.relname not in ('credentials')`,
      );
      for (const { t, c } of refs)
        await tx.q(`update ${t} set ${c} = $1 where ${c} = any($2::uuid[])`, [U.admin, [U.rop, U.operator2]]);
      await tx.q(`delete from app_private.credentials where user_id = any($1::uuid[])`, [[U.rop, U.operator2]]);
      await tx.q(`delete from public.users where id = any($1::uuid[])`, [[U.rop, U.operator2]]);

      expect(await topUpDemo(tx)).toBe(true);
      const [u] = await tx.q<{ n: number }>(
        `select count(*)::int as n from public.users u join app_private.credentials c on c.user_id = u.id where u.login in ('rop', 'operator2')`,
      );
      expect(u!.n).toBe(2);
      const [o] = await tx.q<{ n: number }>(`select count(*)::int as n from public.leads where owner_id = $1`, [
        U.operator2,
      ]);
      expect(o!.n).toBeGreaterThan(0);
      const [p] = await tx.q<{ n: number }>('select count(*)::int as n from public.plans');
      expect(p!.n).toBe(2);
      expect(await topUpDemo(tx)).toBe(false);
    });
  });
});

describe('core operator workflow guards', () => {
  it('ignores an out-of-date stage action without replacing the saved callback or creating an order', async () => {
    await asUser(db, U.operator, async (tx) => {
      const { id } = await newLead(tx, '97 006 72 21');
      const due = inHour();
      await stage(tx, id, 'callback', { due_at: due, expected_version: 0 });
      await tx.exec('savepoint stale_stage');
      await expect(stage(tx, id, 'confirmed', { ...(await withProduct(tx)), expected_version: 0 })).rejects.toThrow(
        /STALE_STAGE/,
      );
      await tx.exec('rollback to savepoint stale_stage');
      const [current] = await tx.q('select stage, stage_version, order_id from public.v_leads where id=$1', [id]);
      expect(current).toEqual({ stage: 'callback', stage_version: 1, order_id: null });
      const tasks = await openTasks(tx, id);
      expect(tasks.map((t) => [t.kind, t.due_at.toISOString()])).toEqual([['callback', due]]);
      await stage(tx, id, 'confirmed', { ...(await withProduct(tx)), expected_version: 1 });
      expect(await openTasks(tx, id)).toEqual([]);
      expect(await tx.q("select id from public.orders where lead_id=$1 and status='confirmed'", [id])).toHaveLength(1);
    });
  });

  it('finds one normalized contact and does not change someone else’s open card on duplicate intake', async () => {
    await asOwner(db, async (tx) => {
      const as = (sub: string) => tx.q("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub })]);
      await as(U.operator);
      const first = await newLead(tx, '97 006 72 22');
      const repeat = await newLead(tx, '+998970067222');
      expect(repeat).toMatchObject({ id: first.id, duplicate: true });
      await as(U.operator2);
      await tx.exec('savepoint duplicate_intake');
      await expect(newLead(tx, '998 97 006 72 22', { note: 'Begona kartaga yozilmasin' })).rejects.toThrow(/DUPLICATE/);
      await tx.exec('rollback to savepoint duplicate_intake');
      const [result] = await tx.q<{ count: number }>(
        "select count(*)::int count from public.lead_events where lead_id=$1 and kind='repeat'",
        [first.id],
      );
      expect(result?.count).toBe(1);
      const leads = await tx.q('select id from public.v_leads where phone_e164=$1', ['+998970067222']);
      expect(leads).toEqual([{ id: first.id }]);
    });
  });
});
