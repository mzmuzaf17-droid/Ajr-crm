-- MVP plan step 2 (docs/loyiha.md 17). Own file: new enum values are usable only after commit.
-- The next migration must not use them as enum literals (the production release runs both in one transaction).
alter type public.app_role add value if not exists 'logistics';
alter type public.app_role add value if not exists 'courier';
alter type public.app_role add value if not exists 'accountant';
alter type public.lead_stage add value if not exists 'success' after 'confirmed';
-- Order path: new (operator) -> approved (ROP) -> handed (logistics, courier) -> success | refused (logistics).
alter type public.order_status add value if not exists 'new';
alter type public.order_status add value if not exists 'approved';
alter type public.order_status add value if not exists 'handed';
alter type public.order_status add value if not exists 'success';
alter type public.order_status add value if not exists 'refused';
