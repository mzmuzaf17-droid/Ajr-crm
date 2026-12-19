-- B1 (docs/loyiha.md 17): history rows for order delivery steps. Separate file: a new enum
-- value cannot be used in the same transaction that adds it.
alter type public.event_kind add value if not exists 'delivery';
