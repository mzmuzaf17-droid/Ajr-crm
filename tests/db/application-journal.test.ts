import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Driver, Tx } from '@/lib/db/driver';
import { DEMO_ROOM, DEMO_USERS } from '@/lib/db/seed-demo';
import { asOwner, freshDb } from './helpers';

/** 18.3: an application that could not become a lead is kept, seen by the ROP and the admin, and turned into a lead. */
let db: Driver;
beforeAll(async () => {
  db = await freshDb();
});
afterAll(async () => {
  await db?.close();
});

type J = Record<string, unknown>;
const { operator: OPERATOR, admin: ADMIN, rop: ROP }: Record<'operator' | 'admin' | 'rop', string> = DEMO_USERS;
const ROOM2 = '00000000-0000-4000-8000-0000000000e2';
const ROP2 = '00000000-0000-4000-8000-0000000000e3';
const PHONE = '+998971112244';

const one = async <T>(tx: Tx, sql: string, args: unknown[] = []) => (await tx.q<{ r: T }>(sql, args))[0]?.r as T;
async function as<T>(tx: Tx, uid: string, fn: () => Promise<T>): Promise<T> {
  await tx.q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid })]);
  await tx.q('set local role authenticated');
  try {
    return await fn();
  } finally {
    await tx.q('reset role').catch(() => undefined);
  }
}
/** An expected error must not end the owner's transaction. */
async function refused(tx: Tx, fn: () => Promise<unknown>): Promise<string> {
  await tx.exec('savepoint s');
  try {
    await fn();
  } catch (e) {
    await tx.exec('rollback to savepoint s');
    await tx.q('reset role');
    return (e as Error).message;
  }
  throw new Error('must be refused');
}

const APPLICATION = {
  full_name: 'Ali',
  phone: null,
  note: 'Narxi?',
  external_id: 'fb-1',
  form: 'f',
  fields: ['name', 'telefon_raqamingiz', 'kasallik'],
  phones: [{ field: 'telefon_raqamingiz', value: '97 111 22 44' }],
};
const keep = (tx: Tx, p: J = {}, reason = 'no_phone', source = 'demo-website') =>
  tx.q('select public.keep_application($1, $2, $3)', [source, { ...APPLICATION, ...p }, reason]);
interface Row {
  id: string;
  reason: string;
  source: string;
  full_name: string | null;
  phone: string | null;
  phones: { field: string; value: string }[];
  fields: string[];
  note: string | null;
  times: number;
}
const list = (tx: Tx, uid = ADMIN) => as(tx, uid, () => tx.q<Row>('select * from public.failed_applications()'));
const count = (tx: Tx, uid: string) =>
  as(tx, uid, () => one<number>(tx, 'select public.failed_applications_count() as r'));
const fix = (tx: Tx, uid: string, id: string, phone = PHONE, name = 'Ali') =>
  as(tx, uid, () => one<J>(tx, 'select public.fix_application($1, $2, $3) as r', [id, phone, name]));
const dismiss = (tx: Tx, uid: string, id: string) =>
  as(tx, uid, () => tx.q('select public.dismiss_application($1)', [id]));
const leads = (tx: Tx, phone = PHONE) =>
  tx.q<{ id: string; full_name: string; source: string; room_id: string; note: string | null }>(
    `select l.id, c.full_name, s.name as source, l.room_id, l.note from public.leads l
     join public.customers c on c.id = l.customer_id join public.sources s on s.id = l.source_id where c.phone_e164 = $1`,
    [phone],
  );
const stored = (tx: Tx) =>
  tx.q<{
    data: J;
    phones: string[];
    digest: string;
    external_id: string | null;
    result: string | null;
    closed_by: string | null;
    lead_id: string | null;
  }>(
    'select data, phones, digest, external_id, result, closed_by, lead_id from app_private.failed_applications order by created_at, id',
  );
/** Nothing to find the client by: a phone can be guessed from a digest. */
const WIPED = { data: {}, phones: [], digest: '', external_id: null };
/** A second room with its own ROP and the Telegram source. */
async function room2(tx: Tx) {
  await tx.q(`insert into public.rooms (id, name) values ($1, 'Ikkinchi')`, [ROOM2]);
  await tx.q(
    `insert into public.users (id, login, full_name, role, room_id) values ($1, 'rop-j', 'Rop Ikki', 'rop', $2)`,
    [ROP2, ROOM2],
  );
  await tx.q(`update public.sources set room_id = $1 where public_key = 'demo-telegram'`, [ROOM2]);
}

describe('kept', () => {
  it('the ROP and the admin see what came and why; the same one again only adds to the count', async () => {
    await asOwner(db, async (tx) => {
      await keep(tx);
      await keep(tx, { external_id: 'fb-2' });
      const rows = await list(tx, ROP);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        reason: 'no_phone',
        full_name: 'Ali',
        phone: null,
        phones: [{ field: 'telefon_raqamingiz', value: '97 111 22 44' }],
        fields: ['name', 'telefon_raqamingiz', 'kasallik'],
        note: 'Narxi?',
        times: 2,
      });
      expect(await list(tx)).toHaveLength(1);
      await keep(tx, { full_name: 'Vali' });
      expect([await count(tx, ROP), await count(tx, ADMIN)]).toEqual([2, 2]);
    });
  });

  it('only known fields are kept, whatever the server is given', async () => {
    await asOwner(db, async (tx) => {
      await keep(tx, { answers: { kasallik: 'diabet' }, token: 'secret' });
      const text = JSON.stringify(await stored(tx));
      expect(text).not.toContain('diabet');
      expect(text).not.toContain('secret');
      // Numbers that are not a phone, and names of questions when the form is right: a ticked box is an answer.
      await keep(tx, { phones: [{ field: 'qand', value: '10.5 12.4 9.8' }], fields: ['Qandli diabet'] }, 'bad_phone');
      expect(JSON.stringify((await stored(tx))[1])).not.toMatch(/12\.4|Qandli/);
    });
  });

  it('a flood stops at 1000 open ones of a source: the list stays usable', async () => {
    await asOwner(db, async (tx) => {
      await keep(tx);
      await tx.q(`insert into app_private.failed_applications (source_id, reason, data, digest)
        select source_id, 'no_phone', '{}', i::text from app_private.failed_applications, generate_series(1, 999) i`);
      expect(await refused(tx, () => keep(tx, { full_name: 'Yana bitta' }))).toContain('TOO_MANY');
      await keep(tx);
      await keep(tx, {}, 'no_phone', 'demo-telegram');
      expect(await count(tx, ADMIN)).toBe(1001);
    });
  });

  it('a wrong source or reason is refused', async () => {
    await asOwner(db, async (tx) => {
      expect(await refused(tx, () => keep(tx, {}, 'no_phone', 'no-such-source'))).toContain('BAD_SOURCE');
      expect(await refused(tx, () => keep(tx, {}, 'other'))).toBeTruthy();
    });
  });
});

describe('who sees it', () => {
  it('an operator nothing; a ROP only the sources of the own room, without a room — the first room', async () => {
    await asOwner(db, async (tx) => {
      await room2(tx);
      await keep(tx);
      await keep(tx, {}, 'no_phone', 'demo-telegram');
      expect(await refused(tx, () => list(tx, OPERATOR))).toContain('FORBIDDEN');
      expect(await count(tx, OPERATOR)).toBe(0);
      const [mine] = await list(tx, ROP);
      const [theirs] = await list(tx, ROP2);
      expect([await count(tx, ROP), await count(tx, ROP2), await count(tx, ADMIN)]).toEqual([1, 1, 2]);
      expect(mine!.id).not.toBe(theirs!.id);
      for (const fn of [
        () => fix(tx, ROP2, mine!.id),
        () => dismiss(tx, ROP2, mine!.id),
        () => fix(tx, OPERATOR, mine!.id),
      ])
        expect(await refused(tx, fn)).toMatch(/FORBIDDEN/);
      expect(await leads(tx)).toEqual([]);
      const seen = async (uid: string) =>
        (await as(tx, uid, () => tx.q<{ source: string }>('select * from public.recent_applications()'))).length;
      await tx.q('select public.ingest_lead($1, $2)', ['demo-telegram', { full_name: 'Bir', phone: '+998971112255' }]);
      expect([await seen(ROP), await seen(ROP2), await seen(ADMIN)]).toEqual([0, 1, 1]);
      expect(await refused(tx, () => seen(OPERATOR))).toContain('FORBIDDEN');
    });
  });

  it('nobody reaches the table or the server-only function', async () => {
    await asOwner(db, async (tx) => {
      expect(
        await refused(tx, () => as(tx, ADMIN, () => tx.q('select * from app_private.failed_applications'))),
      ).toContain('permission denied');
      expect(await refused(tx, () => as(tx, ADMIN, () => keep(tx)))).toContain('permission denied');
    });
  });
});

describe('turned into a lead', () => {
  it('as if it came right: source, note, room and call task; the personal data is wiped', async () => {
    await asOwner(db, async (tx) => {
      await keep(tx);
      const [row] = await list(tx, ROP);
      const r = await fix(tx, ROP, row!.id, '97 111-22-44', ' Ali Valiyev ');
      const [lead, ...more] = await leads(tx);
      expect(more).toEqual([]);
      expect(lead).toMatchObject({ id: r.id, full_name: 'Ali Valiyev', room_id: DEMO_ROOM, note: 'Narxi?' });
      expect(lead!.source).toBe(row!.source);
      expect(
        await one(
          tx,
          `select count(*)::int as r from public.tasks where lead_id = $1 and kind = 'call' and done_at is null`,
          [r.id],
        ),
      ).toBe(1);
      expect(await stored(tx)).toEqual([{ ...WIPED, result: 'lead', closed_by: ROP, lead_id: r.id }]);
      expect(await count(tx, ROP)).toBe(0);
      expect(await refused(tx, () => fix(tx, ROP, row!.id))).toContain('ALREADY_CLOSED');
      // The same application sent again later is not a second one.
      expect(
        await one(tx, 'select public.ingest_lead($1, $2) as r', [
          'demo-website',
          { full_name: 'Ali', phone: PHONE, external_id: 'fb-1' },
        ]),
      ).toEqual({ duplicate: true, repeat: true });
      expect(await leads(tx)).toHaveLength(1);
    });
  });

  it('a phone that is still wrong changes nothing', async () => {
    await asOwner(db, async (tx) => {
      await keep(tx, { phone: '90 12' }, 'bad_phone');
      const [row] = await list(tx);
      expect(row).toMatchObject({ reason: 'bad_phone', phone: '90 12' });
      expect(await refused(tx, () => fix(tx, ADMIN, row!.id, '90 123'))).toContain('BAD_PHONE');
      expect(await count(tx, ADMIN)).toBe(1);
    });
  });

  it('a very long name does not lose it', async () => {
    await asOwner(db, async (tx) => {
      await keep(tx);
      const [row] = await list(tx);
      await fix(tx, ADMIN, row!.id, PHONE, 'x'.repeat(150));
      expect((await leads(tx))[0]!.full_name).toHaveLength(100);
    });
  });

  it('the client already has an open card in another room: written there, and nobody is told whose card it is', async () => {
    await asOwner(db, async (tx) => {
      await room2(tx);
      await tx.q('select public.ingest_lead($1, $2)', ['demo-telegram', { full_name: 'Ali', phone: PHONE }]);
      await keep(tx);
      const [row] = await list(tx, ROP);
      expect(await fix(tx, ROP, row!.id)).toEqual({ id: null, duplicate: true });
      expect(await leads(tx)).toHaveLength(1);
      expect((await stored(tx))[0]).toMatchObject({ result: 'lead', lead_id: null });
    });
  });
});

describe('closed without it', () => {
  it('not needed: gone from the list, the personal data is wiped', async () => {
    await asOwner(db, async (tx) => {
      await keep(tx);
      const [row] = await list(tx, ROP);
      await dismiss(tx, ROP, row!.id);
      expect(await stored(tx)).toEqual([{ ...WIPED, result: 'dismissed', closed_by: ROP, lead_id: null }]);
      expect(await refused(tx, () => dismiss(tx, ROP, row!.id))).toContain('ALREADY_CLOSED');
      await keep(tx);
      expect(await count(tx, ROP)).toBe(1);
    });
  });

  /** The application comes right: what stays on the list (by name). */
  const send = (tx: Tx, p: J) => tx.q('select public.ingest_lead($1, $2)', ['demo-website', { full_name: 'X', ...p }]);
  const open = async (tx: Tx) => (await list(tx)).map((r) => r.full_name).sort();

  it('the application comes right later, with the same phone or the same number: closes by itself', async () => {
    await asOwner(db, async (tx) => {
      await keep(tx, { full_name: 'Telefoni bor', external_id: null });
      await keep(tx, { full_name: 'Raqami bor', external_id: 'fb-5', phones: [] });
      await keep(tx, { full_name: 'Boshqa', external_id: 'fb-9', phones: [] });
      await keep(tx, { full_name: 'Boshqa manba', external_id: 'fb-5', phones: [] }, 'no_phone', 'demo-telegram');
      await send(tx, { phone: PHONE, external_id: 'fb-1' });
      expect(await open(tx)).toEqual(['Boshqa', 'Boshqa manba', 'Raqami bor']);
      await send(tx, { phone: '+998971110009', external_id: 'fb-5' });
      expect(await open(tx)).toEqual(['Boshqa', 'Boshqa manba']);
      expect((await stored(tx)).filter((s) => s.result === 'again')).toHaveLength(2);
    });
  });

  it('a form that gives every application the same number closes nobody else’s', async () => {
    await asOwner(db, async (tx) => {
      const abroad = { phone: '+7 916 123-45-67', phones: [] };
      await keep(tx, { full_name: 'Telefoni bor' });
      await keep(tx, { full_name: 'Chet el 1', ...abroad }, 'bad_phone');
      await send(tx, { phone: '+998971110001', external_id: 'fb-1' });
      expect(await open(tx)).toEqual(['Chet el 1', 'Telefoni bor']);
      await keep(tx, { full_name: 'Telefonsiz 1', phones: [] });
      await keep(tx, { full_name: 'Telefonsiz 2', phones: [] });
      await send(tx, { phone: '+998971110002', external_id: 'fb-1' });
      await send(tx, { phone: '+998971110003', external_id: 'fb-1' });
      expect(await open(tx)).toEqual(['Chet el 1', 'Telefoni bor', 'Telefonsiz 1', 'Telefonsiz 2']);
    });
  });

  it('a phone that stands in many applications, or next to another one, closes none of them', async () => {
    await asOwner(db, async (tx) => {
      const shop = { field: 'sayt_telefoni', value: '71 200 00 00' };
      await keep(tx, { full_name: 'Sayt 1', phones: [shop] });
      await keep(tx, { full_name: 'Sayt 2', phones: [shop] });
      await send(tx, { phone: '+998712000000' });
      const wife = { field: 'xotinim', value: '97 000 11 22' };
      await keep(tx, { full_name: 'Ali', phones: [{ field: 'oʻzim', value: '97 000 11 33' }, wife] });
      await send(tx, { phone: '+998970001122' });
      expect(await open(tx)).toEqual(['Ali', 'Sayt 1', 'Sayt 2']);
    });
  });
});

it('the last accepted applications, with how many times each was sent again', async () => {
  await asOwner(db, async (tx) => {
    const send = () =>
      tx.q('select public.ingest_lead($1, $2)', [
        'demo-website',
        { full_name: 'Ali', phone: PHONE, external_id: 'fb-1' },
      ]);
    await send();
    await send();
    await send();
    const rows = await as(tx, ROP, () => tx.q<J>('select * from public.recent_applications()'));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ phone: PHONE, ignored: 2 });
  });
});
