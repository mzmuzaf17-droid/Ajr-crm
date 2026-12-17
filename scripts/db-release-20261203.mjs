// One-time, forward-only production upgrade for the Dec 3 AJR release.
// Never bootstrap, seed, or replace an existing AJR schema from a deploy.
import { readFile, readdir } from 'node:fs/promises';
import postgres from 'postgres';

const pending = [
  '20261207000000_separate_baza.sql',
  '20261208000000_core_workflow_guards.sql',
  '20261209000000_note_templates.sql',
  '20261214000000_mvp_enum_values.sql',
  '20261214000100_mvp_base.sql',
  '20261214000200_mvp_order_list.sql',
  '20261214000300_mvp_admin_lists.sql',
  '20261214000400_mvp_repeat_week.sql',
  '20261214000500_mvp_assign_room.sql',
  '20261214000600_mvp_workplace.sql',
  '20261214000700_mvp_alerts.sql',
  '20261214000800_mvp_orders.sql',
  '20261214000900_mvp_reports.sql',
  '20261216000000_outbox.sql',
  '20261216000100_stage_times.sql',
  '20261216000200_auto_assign.sql',
  '20261216000300_sla.sql',
  '20261216000400_saved_views.sql',
  '20261216000500_custom_fields.sql',
  '20261216000600_role_perms.sql',
  '20261216000700_webhooks.sql',
  '20261216000800_api_keys.sql',
  '20261216000900_digest.sql',
  '20261217000000_custom_stages.sql',
];
if (!process.env.DATABASE_URL) throw new Error('AJR production release requires DATABASE_URL');
// Use the same database that the running application reads, not an unverified second URL.
const sql = postgres(process.env.DATABASE_URL, { max: 1, prepare: false });
try {
  await sql.begin(async (tx) => {
    await tx`set local lock_timeout = '8s'`;
    await tx`set local statement_timeout = '90s'`;
    await tx`select pg_advisory_xact_lock(92912, 20261203)`;
    const [ledger] = await tx`select to_regclass('app_private.schema_migrations') is not null as present`;
    if (!ledger?.present) throw new Error('AJR release stopped: existing migration ledger was not found');
    const done = new Set((await tx`select name from app_private.schema_migrations`).map((row) => row.name));
    const names = (await readdir('supabase/migrations')).filter((name) => name.endsWith('.sql')).sort();
    const missing = names.filter((name) => !done.has(name));
    if (missing.some((name) => !pending.includes(name))) {
      throw new Error('AJR release stopped: database baseline must be verified before applying this update');
    }
    for (const name of missing) {
      const body = await readFile(`supabase/migrations/${name}`, 'utf8');
      await tx.unsafe(body).simple();
      await tx`insert into app_private.schema_migrations (name) values (${name})`;
    }
    // Validate app-facing schema before transaction commit.
    await tx`select pipeline, stage_version from public.v_leads limit 0`;
    console.log(missing.length ? `AJR upgrade staged: ${missing.join(', ')}` : 'AJR release migrations already applied');
  });
  console.log('AJR production schema verified');
} finally {
  await sql.end();
}
