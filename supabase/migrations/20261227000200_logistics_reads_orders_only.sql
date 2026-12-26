-- B1.4 (docs/loyiha.md 17): the logistics reads orders through its own functions and nothing else. These tables open a
-- row to the person it belongs to ("mine"), whatever the role is: a former operator made logistics would still read old
-- calls and tasks, and marking an Atkaz would show the task it creates. Restrictive: they only take away.
create policy calls_not_logistics on public.calls as restrictive for select to authenticated
  using ((select public.current_app_role())::text is distinct from 'logistics');
create policy tasks_not_logistics on public.tasks as restrictive for select to authenticated
  using ((select public.current_app_role())::text is distinct from 'logistics');
create policy plans_not_logistics on public.plans as restrictive for select to authenticated
  using ((select public.current_app_role())::text is distinct from 'logistics');
create policy note_mentions_not_logistics on public.note_mentions as restrictive for select to authenticated
  using ((select public.current_app_role())::text is distinct from 'logistics');

-- Reference tables were open to every active person. The logistics needs only how to dial.
create policy settings_not_logistics on public.settings as restrictive for select to authenticated
  using (key = 'telephony' or (select public.current_app_role())::text is distinct from 'logistics');
create policy sources_not_logistics on public.sources as restrictive for select to authenticated
  using ((select public.current_app_role())::text is distinct from 'logistics');
create policy sales_scripts_not_logistics on public.sales_scripts as restrictive for select to authenticated
  using ((select public.current_app_role())::text is distinct from 'logistics');
create policy product_objections_not_logistics on public.product_objections as restrictive for select to authenticated
  using ((select public.current_app_role())::text is distinct from 'logistics');
create policy product_cautions_not_logistics on public.product_cautions as restrictive for select to authenticated
  using ((select public.current_app_role())::text is distinct from 'logistics');
create policy claim_rules_not_logistics on public.claim_rules as restrictive for select to authenticated
  using ((select public.current_app_role())::text is distinct from 'logistics');
