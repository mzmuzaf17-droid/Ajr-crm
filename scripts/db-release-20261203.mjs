// One-time, forward-only production upgrade for the Dec 3 AJR release.
// Never bootstrap, seed, or replace an existing AJR schema from a deploy.
import { readFile, readdir } from 'node:fs/promises';
import postgres from 'postgres';
import { activeDatabaseUrl } from './active-db.mjs';

const pending = [
  '20261207000000_separate_baza.sql',
  '20261208000000_core_workflow_guards.sql',
  '20261209000000_note_templates.sql',
  '20261218000000_b1_enum_delivery.sql',
  '20261218000100_b1_delivery.sql',
  '20261219000000_b1_courier_day.sql',
  '20261219010000_plan_today_round.sql',
  '20261220000000_b1_buyout_report.sql',
  '20261221000000_b2_course.sql',
  '20261222000000_b2_repeat_ltv.sql',
  '20261223000000_b3_cautions.sql',
  '20261224000000_b3_claim_rules.sql',
  '20261224000100_b3_objections.sql',
  '20261224000200_b3_claim_exceptions.sql',
  '20261224000000_u31_contacts_address.sql',
  '20261224000100_u31_talk.sql',
  '20261224000200_u31_tasks_owner.sql',
  '20261224000300_u31_orders_scripts.sql',
  '20261224000400_u31_quick_notes.sql',
  '20261224000500_u33_messages_seen.sql',
  '20261224000600_u34_home.sql',
  '20261225000000_u36_card.sql',
  '20261225010000_u37_illnesses.sql',
  '20261225020000_b4_ad_spend.sql',
  '20261225030000_b4_ad_rop_read.sql',
  '20261225030100_b4_prepay_advice.sql',
  '20261225030200_b4_first_call_sla.sql',
  '20261225040000_fast_access_checks.sql',
  '20261226000000_b44_lead_distribution.sql',
  '20261226010000_b44_repeat_from_other_room.sql',
  '20261226020000_b44_repeat_call_today.sql',
  '20261226030000_b45_same_application.sql',
  '20261226040000_b45_spam_again.sql',
  '20261226040000_task_lock_order.sql',
  '20261226050000_application_journal.sql',
  '20261227000000_order_path_enum_logistics.sql',
  '20261227000100_order_path.sql',
  '20261227000200_logistics_reads_orders_only.sql',
  '20261227010000_customer_lock_order.sql',
  '20261227020000_b44_day_off.sql',
  '20261228000000_b23_price_formats.sql',
  '20261228010000_b15_orders_section.sql',
  '20261228010000_b23_first_order.sql',
  '20261229000000_u39_home_days.sql',
  '20261230000000_b1_came_back.sql',
  '20261230000000_u41_profile.sql',
  '20261230010000_b44_day_off_ends.sql',
  '20261231000000_u42_task_queue.sql',
  '20270101000000_b24_course_result.sql',
  '20270101010000_b24_course_result_fix.sql',
  '20270101020000_session_after_password.sql',
  '20270102000000_b46_ad_spend_import.sql',
];
const url = await activeDatabaseUrl();
if (!url) throw new Error('AJR production release requires DATABASE_URL');
// Use the same database that the running application reads, not an unverified second URL.
const sql = postgres(url, { max: 1, prepare: false });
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
    await tx`select pipeline, stage_version, district from public.v_leads limit 0`;
    await tx`select reply_to from public.v_lead_events limit 0`;
    console.log(
      missing.length ? `AJR upgrade staged: ${missing.join(', ')}` : 'AJR release migrations already applied',
    );
  });
  console.log('AJR production schema verified');
} finally {
  await sql.end();
}
