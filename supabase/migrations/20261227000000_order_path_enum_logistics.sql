-- B1.4 (docs/loyiha.md): the logistics role. A new enum value cannot be used in the transaction that adds it,
-- so the rest of this release compares the role as text outside plpgsql bodies.
alter type public.app_role add value if not exists 'logistics';
