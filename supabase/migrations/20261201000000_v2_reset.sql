-- v2 restart (docs/loyiha.md). Removes v1 objects if a database already has them.
-- On a fresh database every statement is a no-op. v1 migrations are kept in supabase/archive/v1 for history.

drop view if exists public.v_batch_stats, public.v_daily_metrics, public.v_leads, public.v_operator_stats, public.v_queue cascade;

drop table if exists
  public.audit_log, public.batches, public.lead_applications, public.lead_events, public.lead_items,
  public.lead_private, public.messages, public.notifications, public.tasks, public.work_sessions,
  public.leads, public.customers, public.districts, public.regions, public.refuse_reasons,
  public.sources, public.products, public.profiles, public.rooms, public.app_settings,
  app_private.credentials, app_private.mfa_totp, app_private.login_attempts
cascade;

-- Every non-extension function in public and app_private (v1 business rules).
do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'app_private')
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    execute format('drop function if exists %s cascade', f.sig);
  end loop;
end
$$;

drop type if exists
  public.app_role, public.dedup_result, public.lead_event_kind, public.lead_stage, public.lost_kind,
  public.notification_kind, public.order_review, public.price_kind, public.shift_kind, public.source_kind,
  public.task_kind, public.task_status, public.theme_pref, public.work_status
cascade;
