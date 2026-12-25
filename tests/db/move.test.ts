// Region move between two real Postgres databases. Needs a server, so it runs only when
// MOVE_TEST_ADMIN_URL points to one (a superuser connection to a throwaway cluster).
import { spawnSync } from 'node:child_process';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error a plain Node script without types
import { activeDatabaseUrl } from '../../scripts/active-db.mjs';
// @ts-expect-error a plain Node script without types
import { moveDatabase } from '../../scripts/db-move.mjs';

const adminUrl = process.env.MOVE_TEST_ADMIN_URL;

describe.skipIf(!adminUrl)('region move', () => {
  const url = (db: string) => {
    const u = new URL(adminUrl ?? 'postgres://skipped');
    u.username = 'move_owner';
    u.password = 'move_owner';
    u.pathname = `/${db}`;
    return u.toString();
  };
  const names = ['move_from', 'move_to', 'move_bad', 'move_broken', 'move_used'];
  const [from, to, bad, broken, used] = names.map(url) as [string, string, string, string, string];
  const run = async <T>(target: string, fn: (sql: postgres.Sql) => Promise<T>) => {
    const sql = postgres(target, { max: 1, onnotice: () => {} });
    try {
      return await fn(sql);
    } finally {
      await sql.end();
    }
  };
  const node = (args: string[], target = from) =>
    expect(
      spawnSync(process.execPath, args, { env: { ...process.env, DATABASE_URL: target }, encoding: 'utf8' }).status,
    ).toBe(0);

  /** By hand, as in docs/deploy.md 9. */
  const byHand = (env: Record<string, string>, ...args: string[]) => {
    const r = spawnSync(process.execPath, ['scripts/db-move.mjs', ...args], {
      env: { PATH: process.env.PATH, ...env } as unknown as NodeJS.ProcessEnv,
      encoding: 'utf8',
    });
    return { status: r.status, text: r.stdout + r.stderr };
  };
  const write = (target: string) => run(target, (sql) => sql`update public.products set name = name`);

  beforeAll(async () => {
    await run(adminUrl!, async (sql) => {
      for (const db of names) await sql.unsafe(`drop database if exists ${db}`);
      await sql.unsafe('drop role if exists move_owner');
      // Like the owner role of a managed Postgres: not a superuser.
      await sql.unsafe(`create role move_owner login password 'move_owner' createdb createrole bypassrls`);
      for (const r of ['anon', 'authenticated', 'service_role']) {
        await sql.unsafe(`do $$ begin create role ${r} nologin; exception when duplicate_object then null; end $$`);
        await sql.unsafe(`grant ${r} to move_owner with admin option`);
      }
      for (const db of names) await sql.unsafe(`create database ${db} owner move_owner`);
    });
    node(['scripts/db-migrate.mjs', '--seed']);
    node(['--experimental-strip-types', 'scripts/db-seed-demo.mts']);
  });

  afterAll(() =>
    run(adminUrl!, async (sql) => {
      for (const db of names) await sql.unsafe(`drop database if exists ${db} with (force)`);
    }),
  );

  it('a target with a different structure stops the move and the old database stays writable', async () => {
    await run(bad, (sql) => sql.unsafe('create schema app_private; create table public.stray (id int)'));
    await expect(moveDatabase(from, bad)).rejects.toThrow();
    await run(from, (sql) => sql`update public.products set name = name`);
    expect(await activeDatabaseUrl({ DATABASE_URL: from, CRM_DATABASE_URL: bad })).toBe(from);
  });

  it('a copy that fails half way reopens the old database and leaves nothing on the new one', async () => {
    node(['scripts/db-migrate.mjs'], broken);
    await run(broken, (sql) =>
      sql.unsafe(
        `alter table public.orders drop constraint orders_total_check, add constraint orders_total_check check (total < 0)`,
      ),
    );
    await expect(moveDatabase(from, broken)).rejects.toThrow(/orders_total_check/);
    await run(from, (sql) => sql`update public.products set name = name`);
    expect((await run(broken, (sql) => sql`select count(*)::int as n from public.users`))[0]!.n).toBe(0);
    expect(await activeDatabaseUrl({ DATABASE_URL: from, CRM_DATABASE_URL: broken })).toBe(from);
  });

  it('a database in use is not touched at all, not even migrated', async () => {
    await run(used, (sql) => sql.unsafe('create table public.users (id int); insert into public.users values (1)'));
    await expect(moveDatabase(from, used)).rejects.toThrow(/already has users/);
    const [r] = await run(used, (sql) => sql`select to_regnamespace('app_private') as schema`);
    expect(r!.schema).toBeNull();
  });

  it('by hand: a refused row is not printed, it holds the client', async () => {
    const r = byHand({ OLD_DATABASE_URL: from, DATABASE_URL: broken });
    expect(r.status).toBe(1);
    expect(r.text).toContain('orders_total_check');
    expect(r.text).not.toMatch(/Failing row|detail|where:/);
    await write(from);
  });

  it('by hand: cut off in the middle, the old database can be opened again', async () => {
    // What a killed run leaves behind: the switch is on, the new database is empty.
    await run(from, (sql) => sql.unsafe('alter database move_from set default_transaction_read_only = on'));
    await expect(write(from)).rejects.toThrow(/read-only/);
    expect(byHand({ OLD_DATABASE_URL: from }, '--reopen')).toMatchObject({ status: 0 });
    await write(from);
  });

  it('by hand: a pooled address is refused, the switch would not reach every connection', () => {
    const r = byHand({ OLD_DATABASE_URL: 'postgres://u:secret@ep-x-pooler.eu.neon.tech/db', DATABASE_URL: to });
    expect(r.status).toBe(1);
    expect(r.text).toContain('unpooled');
    expect(r.text).not.toContain('secret');
  });

  it('copies every row, stops writes on the old database and never runs twice', async () => {
    const leads = await run(from, (sql) => sql`select count(*)::int as n, max(updated_at) as last from public.leads`);
    expect(leads[0]!.n).toBeGreaterThan(0);
    expect(await activeDatabaseUrl({ DATABASE_URL: from, CRM_DATABASE_URL: to })).toBe(from);

    expect(await moveDatabase(from, to)).toBe(true);

    expect(await run(to, (sql) => sql`select count(*)::int as n, max(updated_at) as last from public.leads`)).toEqual(
      leads,
    );
    await expect(run(from, (sql) => sql`update public.products set name = name`)).rejects.toThrow(/read-only/);
    // Triggers, keys and numbering work on the new side.
    await run(to, async (sql) => {
      expect((await sql`select 1 from pg_trigger where tgenabled = 'D'`).length).toBe(0);
      expect((await sql`select 1 from pg_constraint where contype = 'f'`).length).toBeGreaterThan(10);
      const [e] =
        await sql`insert into public.lead_events (lead_id, kind) select id, 'note' from public.leads limit 1 returning id`;
      const [m] = await sql`select max(id) as id from public.lead_events`;
      expect(e!.id).toBe(m!.id);
    });
    expect(await activeDatabaseUrl({ DATABASE_URL: from, CRM_DATABASE_URL: to })).toBe(to);

    expect(await moveDatabase(from, to)).toBe(false);
    expect(byHand({ OLD_DATABASE_URL: from, DATABASE_URL: to })).toMatchObject({ status: 0 });
  });

  it('by hand: the mark is there but the old database takes writes (a restored copy): an error, not "already done"', async () => {
    byHand({ OLD_DATABASE_URL: from }, '--reopen');
    const r = byHand({ OLD_DATABASE_URL: from, DATABASE_URL: to });
    expect(r.status).toBe(1);
    expect(r.text).toContain('still accepts writes');
    await write(from);
  });
});
