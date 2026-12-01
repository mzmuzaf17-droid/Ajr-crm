-- v2.2 (docs/loyiha.md 12): ROP role and the "assigned" history event. Own file: new enum values are usable after commit.
alter type public.app_role add value if not exists 'rop' after 'operator';
alter type public.event_kind add value if not exists 'assigned';
