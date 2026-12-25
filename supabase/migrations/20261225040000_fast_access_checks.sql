-- Speed (docs/loyiha.md 18.1): "may this person see the row?" is answered once per query, not again for every row.
-- Postgres computes `(select f())` one time for the whole query; a bare `f()` was called for each row, so a board over
-- 60 000 leads took seconds. Who sees which row does not change (tests/db/access.test.ts); no table or data is touched.
--
-- The role is asked as yes/no, `(select f() = 'admin')`, on purpose. With `(select f()) = 'admin'` Postgres expects the
-- admin to see almost no rows and joins tasks to leads by comparing every pair: 27 million for 8 000 leads.
--
-- Rows that belong to a lead ask `public.leads`, and its own policies decide. For a colleague invited to one card
-- (app.open_lead) this opens the same rows as the *_invited policies already do.

alter policy leads_read on public.leads using (
  (select public.current_app_role() = 'admin')
  or ((select public.current_app_role() = 'rop') and room_id = (select public.current_room_id()))
  or ((select public.current_app_role() = 'operator') and owner_id = (select auth.uid()))
);

-- The admin sees every lead, and every client, order and history row has one, so no lookup is needed for them.
alter policy customers_read on public.customers using (
  (select public.current_app_role() = 'admin')
  or exists (select 1 from public.leads l where l.customer_id = customers.id)
);
alter policy orders_read on public.orders using (
  (select public.current_app_role() = 'admin')
  or exists (select 1 from public.leads l where l.id = orders.lead_id)
);
alter policy order_items_read on public.order_items using (
  (select public.current_app_role() = 'admin')
  or exists (select 1 from public.orders o where o.id = order_items.order_id)
);
alter policy lead_events_read on public.lead_events using (
  (select public.current_app_role() = 'admin')
  or exists (select 1 from public.leads l where l.id = lead_events.lead_id)
);

-- Read for one client at a time.
alter policy customer_contacts_read on public.customer_contacts using (
  exists (select 1 from public.leads l where l.customer_id = customer_contacts.customer_id)
);
alter policy customer_profile_read on public.customer_profile using (
  exists (select 1 from public.leads l where l.customer_id = customer_profile.customer_id)
);

alter policy tasks_read on public.tasks using (
  (select public.current_app_role() = 'admin')
  or assignee_id = (select auth.uid())
  or created_by = (select auth.uid())
  or ((select public.current_app_role() = 'rop') and exists (select 1 from public.leads l where l.id = tasks.lead_id))
);
alter policy calls_read on public.calls using (
  (select public.current_app_role() = 'admin')
  or user_id = (select auth.uid())
  or exists (select 1 from public.leads l where l.id = calls.lead_id)
);

alter policy users_read on public.users using (
  (select public.current_app_role() = 'admin')
  or id = (select auth.uid())
  or room_id = (select public.current_room_id())
);
alter policy plans_read on public.plans using (
  (select public.current_app_role() = 'admin')
  or user_id = (select auth.uid())
  or ((select public.current_app_role() = 'rop') and exists (
    select 1 from public.users u where u.id = plans.user_id and u.room_id = (select public.current_room_id())
  ))
);
alter policy rooms_read on public.rooms using (
  (select public.current_app_role() = 'admin') or id = (select public.current_room_id())
);
alter policy export_log_read on public.export_log using (
  (select public.current_app_role() = 'admin') or user_id = (select auth.uid())
);
alter policy settings_read on public.settings using ((select public.current_app_role()) is not null);
alter policy products_read on public.products using ((select public.current_app_role()) is not null);
alter policy sources_read on public.sources using ((select public.current_app_role()) is not null);
