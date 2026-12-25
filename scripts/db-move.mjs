// Copies the live database to a new, empty one (region move), once.
// Steps: same migrations on the target -> compare schemas -> stop writes on the source -> copy in one
// transaction -> compare every table -> leave a mark on the target. The source is never changed except for
// its read-only switch; it stays read-only after success (backup) and is reopened after any failure.
// Never prints connection strings or row contents.
import { spawnSync } from 'node:child_process';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import postgres from 'postgres';
import { isMoved } from './active-db.mjs';

const TABLES = `
  select n.nspname as schema, c.relname as name, c.oid::regclass::text as ref,
    (select string_agg(quote_ident(a.attname), ', ' order by a.attnum) from pg_attribute a
      where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped and a.attgenerated = '') as columns
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where c.relkind = 'r' and n.nspname in ('public', 'app_private')
    and c.relname not in ('schema_migrations', 'database_move')
  order by 1, 2`;

// One text line per object, equal on both sides or the move stops.
const SHAPE = `
  select 'column ' || n.nspname || '.' || c.relname || '.' || a.attname || ' ' || format_type(a.atttypid, a.atttypmod)
      || ' ' || a.attnotnull::text || a.attgenerated::text || a.attidentity::text as line
    from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
    where c.relkind in ('r', 'v') and n.nspname in ('public', 'app_private') and a.attnum > 0 and not a.attisdropped
      and c.relname <> 'database_move'
  union all
  select 'function ' || p.oid::regprocedure || ' ' || md5(p.prosrc) || ' ' || p.prosecdef::text
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'app_private', 'auth')
  union all
  select 'trigger ' || t.tgrelid::regclass || ' ' || t.tgname || ' ' || t.tgenabled::text from pg_trigger t
    join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
    where not t.tgisinternal and n.nspname in ('public', 'app_private')
  union all
  select 'constraint ' || k.conrelid::regclass || ' ' || k.conname || ' ' || k.contype::text from pg_constraint k
    join pg_namespace n on n.oid = k.connamespace
    where k.conrelid <> 0 and k.contype <> 'n' and n.nspname in ('public', 'app_private')
  union all
  select 'index ' || schemaname || '.' || indexname from pg_indexes where schemaname in ('public', 'app_private')
    and tablename <> 'database_move'
  union all
  select 'policy ' || schemaname || '.' || tablename || ' ' || policyname from pg_policies
    where schemaname in ('public', 'app_private')
  union all
  select 'enum ' || e.enumtypid::regtype || ' ' || e.enumlabel from pg_enum e
    join pg_type y on y.oid = e.enumtypid join pg_namespace n on n.oid = y.typnamespace
    where n.nspname in ('public', 'app_private')
  union all
  select 'migration ' || name from app_private.schema_migrations`;

const connect = (url) =>
  postgres(url, { max: 1, prepare: false, onnotice: () => {}, connection: { TimeZone: 'UTC', search_path: 'public' } });

async function assertSameShape(source, target) {
  const lines = async (sql) => new Set((await sql.unsafe(SHAPE)).map((r) => r.line));
  const [a, b] = [await lines(source), await lines(target)];
  const diff = [
    ...[...a].filter((l) => !b.has(l)).map((l) => `- ${l}`),
    ...[...b].filter((l) => !a.has(l)).map((l) => `+ ${l}`),
  ];
  if (diff.length) throw new Error(`the two databases have different structure:\n${diff.slice(0, 40).join('\n')}`);
}

async function hasUsers(url) {
  const sql = connect(url);
  try {
    const [{ t }] = await sql`select to_regclass('public.users') as t`;
    return t !== null && (await sql`select 1 from public.users limit 1`).length > 0;
  } finally {
    await sql.end();
  }
}

async function isReadOnly(url) {
  const sql = connect(url);
  try {
    const [{ mode }] = await sql`select current_setting('default_transaction_read_only') as mode`;
    return mode === 'on';
  } finally {
    await sql.end();
  }
}

async function setReadOnly(url, on) {
  const sql = connect(url);
  try {
    const [{ db }] = await sql`select quote_ident(current_database()) as db`;
    // A read-only default applies to this session too when reopening, so lift it first.
    await sql.unsafe('set session characteristics as transaction read write');
    await sql.unsafe(
      `alter database ${db} ${on ? 'set default_transaction_read_only = on' : 'reset default_transaction_read_only'}`,
    );
    // The setting is read when a connection opens: close the ones that are already open.
    await sql`select pg_terminate_backend(pid) from pg_stat_activity
      where datname = current_database() and usename = current_user and pid <> pg_backend_pid()`;
  } finally {
    await sql.end();
  }
}

const fingerprint = async (tx, ref) => {
  const [row] = await tx.unsafe(
    `select count(*)::int as rows, md5(coalesce(string_agg(h, '' order by h collate "C"), '')) as hash
     from (select md5(t::text) as h from ${ref} t) x`,
  );
  return row;
};

async function copyAll(source, target) {
  await source.begin('isolation level repeatable read read only', async (from) => {
    await from`set local row_security = off`;
    const [{ mode }] = await from`select current_setting('default_transaction_read_only') as mode`;
    if (mode !== 'on') throw new Error('the old database still accepts writes');
    await target.begin(async (to) => {
      await to`set local row_security = off`;
      const tables = await from.unsafe(TABLES);
      const keys =
        await to.unsafe(`select k.conrelid::regclass::text as ref, quote_ident(k.conname) as name, pg_get_constraintdef(k.oid) as def
        from pg_constraint k join pg_namespace n on n.oid = k.connamespace
        where k.contype = 'f' and n.nspname in ('public', 'app_private')`);
      for (const k of keys) await to.unsafe(`alter table ${k.ref} drop constraint ${k.name}`);
      for (const t of tables) await to.unsafe(`alter table ${t.ref} disable trigger user`);
      // Migrations put default rows in: the live rows replace them.
      await to.unsafe(`truncate ${tables.map((t) => t.ref).join(', ')}`);
      for (const t of tables) {
        await pipeline(
          await from.unsafe(`copy ${t.ref} (${t.columns}) to stdout`).readable(),
          await to.unsafe(`copy ${t.ref} (${t.columns}) from stdin`).writable(),
        );
      }
      const sequences = await from`select format('%I.%I', schemaname, sequencename) as ref from pg_sequences
        where schemaname in ('public', 'app_private')`;
      for (const s of sequences) {
        const [v] = await from.unsafe(`select last_value::text as value, is_called from ${s.ref}`);
        await to`select setval(${s.ref}::regclass, ${v.value}::bigint, ${v.is_called})`;
      }
      for (const t of tables) await to.unsafe(`alter table ${t.ref} enable trigger user`);
      // Adding the keys back also checks every row against them.
      for (const k of keys) await to.unsafe(`alter table ${k.ref} add constraint ${k.name} ${k.def}`);

      for (const t of tables) {
        const [a, b] = [await fingerprint(from, t.ref), await fingerprint(to, t.ref)];
        if (a.rows !== b.rows || a.hash !== b.hash)
          throw new Error(`${t.ref}: copy differs (${a.rows} and ${b.rows} rows)`);
        console.log(`db-move: ${t.ref} ${a.rows} rows, equal`);
      }
      await to`create table app_private.database_move (moved_at timestamptz not null default now())`;
      await to`insert into app_private.database_move default values`;
    });
  });
}

export async function moveDatabase(sourceUrl, targetUrl) {
  if (await isMoved(targetUrl)) {
    console.log('db-move: already done, nothing copied');
    return false;
  }
  // Before the migrations: a database in use by mistake is not touched at all.
  if (await hasUsers(targetUrl)) throw new Error('db-move: the new database already has users, nothing was changed');
  // The migration script prefers the unpooled URL: point both at the new database.
  const migrated = spawnSync(process.execPath, ['scripts/db-migrate.mjs'], {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: targetUrl, DATABASE_URL_UNPOOLED: targetUrl },
  });
  if (migrated.status !== 0) throw new Error('db-move: migrations failed on the new database');

  const check = connect(sourceUrl);
  const target = connect(targetUrl);
  try {
    await target.begin((tx) => tx.unsafe('set local role authenticated; select 1 from public.users limit 0').simple());
    await assertSameShape(check, target);
    await check.end();
    try {
      await setReadOnly(sourceUrl, true);
      const source = connect(sourceUrl);
      try {
        await copyAll(source, target);
      } finally {
        await source.end();
      }
    } catch (e) {
      // Only the message: the other fields of a database error repeat the refused row, with the client in it.
      const reason = `db-move: ${e.message}`;
      const closed = await setReadOnly(sourceUrl, false).then(
        () => null,
        (again) => again.message,
      );
      if (closed !== null)
        throw new Error(
          `${reason}\ndb-move: THE OLD DATABASE IS STILL READ-ONLY (${closed}). Run the same command again, or open it with --reopen.`,
        );
      console.error('db-move: failed, the old database accepts writes again');
      throw new Error(reason);
    }
    await target.unsafe('analyze');
  } finally {
    await check.end();
    await target.end();
  }
  console.log('db-move: done, the old database is read-only');
  return true;
}

// By hand, on the new server (docs/deploy.md 9): OLD_DATABASE_URL=... DATABASE_URL=... node scripts/db-move.mjs
// Cut off in the middle (a lost connection, a restart)? Run it again, or give up with --reopen: the old one takes writes.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { OLD_DATABASE_URL: from, DATABASE_URL: to } = process.env;
  const reopen = process.argv.includes('--reopen');
  const stop = (text) => {
    console.error(text);
    process.exit(1);
  };
  if (!from || (!reopen && (!to || from === to)))
    stop('Usage: OLD_DATABASE_URL=<live> DATABASE_URL=<new, empty> node scripts/db-move.mjs [--reopen [--force]]');
  // Behind a pooler every command may take another connection: the switch would not be sure.
  if (/@[^/]*-pooler\./.test(from)) stop('db-move: use the unpooled address of the old database (without "-pooler")');
  try {
    if (reopen) {
      // After a finished move the clients would be split between two databases.
      const finished = to && !process.argv.includes('--force') && (await isMoved(to).catch(() => null));
      if (finished === null)
        stop(
          'db-move: the new database does not answer. If the move was never finished, add --force to open the old one.',
        );
      if (finished)
        stop(
          'db-move: the move is finished, new clients are in the new database. To go back to the old one all the same, stop the app here and add --force.',
        );
      await setReadOnly(from, false);
      console.log('db-move: the old database accepts writes again');
    } else if (!(await moveDatabase(from, to)) && !(await isReadOnly(from))) {
      // The mark came with a restored copy, or somebody opened the old one again: what it got since then is not here.
      stop(
        'db-move: the new database has the mark of a move, but the old one still accepts writes. Start with an empty new database.',
      );
    }
  } catch (e) {
    stop(e.message);
  }
}
